// AUTO-DASH step 4 (AD-01, AD-02, AD-10, AD-11): the template grammar (templateGen.js) and the quality gate (gate.js).
// 300 specs from question x audience x project kind, unique and deterministic; every one filled on the construction demo passes the gate;
// the gate rejects one known-bad page per rule, with the rule named. Node, no browser.
// Usage: node scripts/test-dash-gen.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { CATALOGUE } from '../src/dashboard/catalogue.js';
import { QUESTIONS, AUDIENCES, KINDS, generateTemplates, fillTemplate, tierOf } from '../src/dashboard/templateGen.js';
import { gatePage, textWidth } from '../src/dashboard/gate.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// the construction demo with a cost plan and a baseline (as test-dashboard-templates.mjs)
const P = { ...E.buildConstruction(), ext: {} }, S = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, S, { ...emptyInputs(), lumpSums }, null).per;
const baseline = E.solveCPM({ ...P, activities: P.activities.map(a => ({ ...a, dur: Math.floor(a.dur * 0.8) })) });
const ctx = { priced, startIso: '2024-07-15', day0: Date.UTC(2024, 6, 15), baseline };

console.log('grammar: 15 questions x 4 audiences x 5 kinds = 300 specs');
eq([QUESTIONS.length, AUDIENCES.length, KINDS.length], [15, 4, 5], 'grammar tables');
const T = generateTemplates();
eq(T.length, 300, '300 templates');
eq(new Set(T.map(t => t.id)).size, 300, 'unique ids');
ok(T.every(t => /^Q(0[1-9]|1[0-5])-[a-z]+-[a-z]+$/.test(t.id)), 'ids are Qnn-audience-kind');
const body = (t) => JSON.stringify(t.slots.map(s => s.map(d => [d.catalogue, d.form, d.query, d.layout])));
eq(new Set(T.map(body)).size, 300, 'unique content: no two specs draw the same tiles');
eq(JSON.stringify(generateTemplates()), JSON.stringify(T), 'deterministic: two runs give equal JSON');
ok(T.every(t => t.slots.every(s => s.every(d => normalizeDescription(d).ok))), 'every tile and fallback passes normalizeDescription');
ok(T.every(t => t.slots.length >= 7 && t.slots.length <= 9), 'R12 at spec level: 7-9 tiles');
ok(T.every(t => t.tier >= 0 && t.tier <= 4), 'every spec names the data tier it wants (D0-D4)');
const cats = new Set(T.flatMap(t => t.slots.flat().map(d => d.catalogue)));
for (const c of ['C49', 'C50', 'C51', 'C52', 'C53', 'C54']) ok(cats.has(c), 'the grammar uses the AUTO-DASH form row ' + c);
ok([...cats].every(c => CATALOGUE.some(r => r.id === c)), 'only catalogue rows');

console.log('data tier of the demo');
eq(tierOf(P, ctx), 2, 'construction demo with baseline and costs = D2');
eq(tierOf(P, {}), 0, 'no baseline = D0');

console.log('every template filled on the construction demo passes the gate');
const fails = [];
for (const t of T) {
  const { page, gate } = fillTemplate(t, P, S, ctx);
  if (!gate.pass) fails.push(t.id + ': ' + gate.failures.map(f => f.rule + ' ' + f.tile + ' ' + f.why).join('; '));
  else n++;
  if (t === T[0]) {
    ok(page.widgets.every(w => /\d/.test(w.title)), 'AD-02: every title has a computed part');
    eq(page.gen, { template: t.id, question: t.question, audience: t.audience, kind: t.kind }, 'page records its template');
  }
}
assert.equal(fails.length, 0, fails.length + ' templates fail the gate:\n' + fails.slice(0, 12).join('\n'));

console.log('the gate rejects one known-bad page per rule');
const good = fillTemplate(T[0], P, S, ctx).page;
const W = good.widgets, kpi = W.find(w => w.form === 'kpi'), chart = W.find(w => ['histogram', 'line', 'banana', 'waterfall', 'ranked'].includes(w.form));
const swap = (w, patch) => ({ ...good, widgets: good.widgets.map(x => (x.id === w.id ? { ...x, ...patch } : x)) });
const C = Object.fromEntries(CATALOGUE.map(c => [c.id, c.description]));
const tile = (cat, patch) => ({ ...C[cat], id: 'bad', title: 'Bad tile 1', layout: { x: 0, y: 99, w: 12, h: 4 }, ...patch });
const plus = (w) => ({ ...good, widgets: [...good.widgets, w] });
const BAD = [
  ['R1', 'a bare metric name as title', swap(chart, { title: C[chart.catalogue].title })],
  ['R2', 'rainbow colours', swap(chart, { options: { ...chart.options, colors: { a: '#d62728', b: '#1f77b4', c: '#2ca02c', d: '#9467bd', e: '#ff7f0e' } } })],
  ['R3', 'pie with more than 3 parts', swap(chart, { form: 'pie', query: C.C37.query, catalogue: 'C37' })],
  ['R3', 'radar', swap(chart, { form: 'radar' })],
  ['R3', 'gauge', swap(chart, { form: 'gauge' })],
  ['R3', '3D', swap(chart, { form: 'bar3d' })],
  ['R4', 'pie of one part (a gauge)', swap(chart, { form: 'pie', query: C.C25.query, catalogue: 'C25' })],
  ['R5', 'baseline styled per tile', swap(chart, { format: { series: { 'Baseline · Forecast': { color: '#ff0000', type: 'column' } } } })],
  ['R6', 'categories on a time chart', swap(chart, { form: 'line', query: C.C37.query, catalogue: 'C37' })],
  ['R7', 'drop shadow', swap(chart, { format: { tile: { shadow: 'soft' } } })],
  ['R8', 'bar axis not from zero', swap(chart, { form: 'histogram', format: { axes: { y: { min: 10 } } } })],
  ['R8', 'side-by-side charts on two scales', plus({ ...chart, id: 'side', query: { ...chart.query, top: 3 }, format: { axes: { y: { min: 0, max: 1e6 } } }, layout: { ...chart.layout, x: (chart.layout.x + 6) % 12 } })],
  ['R9', 'KPI without a delta', swap(kpi, { title: 'Critical 0' })],
  ['R10', 'DCMA without guidance', plus(tile('C36', { form: 'kpi', title: 'DCMA pass 86 % (-14)' }))],
  ['R11', 'empty tile', plus(tile('C03', { title: 'Material 0 t' }))],
  ['R12', 'too few tiles', { ...good, widgets: good.widgets.slice(0, 3) }],
  ['R12', 'action before status', { ...good, widgets: good.widgets.map(w => (w.form === 'table' ? { ...w, layout: { ...w.layout, y: -1 } } : w)) }],
  ['duplicate', 'the same tile twice', plus({ ...chart, id: 'twin', layout: { ...chart.layout, y: 99 } })],
  ['fit', 'title wider than the tile', swap(kpi, { title: kpi.title + ' and a very long explanation nobody can read on a small tile at all' })],
  ['contrast', 'pale colour on white', swap(chart, { options: { ...chart.options, colors: { main: '#f2f2f2' } } })],
];
eq(gatePage(good, P, S, ctx).pass, true, 'the good page passes');
for (const [rule, what, page] of BAD) {
  const g = gatePage(page, P, S, ctx), hit = g.failures.find(f => f.rule === rule);
  ok(!g.pass && hit, rule + ' rejects ' + what + ' (got ' + g.failures.map(f => f.rule).join(', ') + ')');
  ok(hit.why && hit.fix, rule + ' names why and a fix');
}

console.log('AD-11: the Before page (pie 100 %, "Critical 0", no baseline) fails with 3 named reasons');
const before = { id: 'before', title: 'Overview', widgets: [
  tile('C25', { id: 'b1', title: 'Status', layout: { x: 0, y: 0, w: 4, h: 4 } }),
  tile('C37', { id: 'b2', form: 'kpi', title: 'Critical 0', layout: { x: 4, y: 0, w: 4, h: 2 } }),
  tile('C38', { id: 'b3', title: 'Milestone tracker', layout: { x: 8, y: 0, w: 4, h: 4 } })] };
const bg = gatePage(before, P, S, { ...ctx, baseline: undefined });
ok(new Set(bg.failures.map(f => f.rule)).size >= 3, 'three distinct reasons: ' + [...new Set(bg.failures.map(f => f.rule))].join(', '));
ok(bg.failures.some(f => f.rule === 'R4') && bg.failures.some(f => f.rule === 'R9') && bg.failures.some(f => f.rule === 'baseline'), 'pie as gauge, KPI without delta, missing baseline');

console.log('text fit: measured with canvas measureText, estimated in Node');
ok(textWidth('abcd', '12px sans-serif') === 4 * 12 * 0.56, 'Node (no canvas): the 0.56 em estimate');
const fonts = [];
globalThis.OffscreenCanvas = class { getContext() { return { set font(f) { fonts.push(f); }, measureText: (t) => ({ width: t.length * 40 }) }; } };
const M = await import('../src/dashboard/gate.js?measured'); // a fresh module: it finds the canvas
ok(M.textWidth('abcd', '12px Inter') === 160 && fonts.includes('12px Inter'), 'a canvas: measureText decides, with the font');
const fitM = M.gatePage(good, P, S, ctx).failures.filter(f => f.rule === 'fit');
ok(gatePage(good, P, S, ctx).pass && fitM.length && /needs \d+ px/.test(fitM[0].why), 'a measured wide font fails fit where the estimate passed: ' + (fitM[0] || {}).why);
ok(fonts.some(f => /^12px .*(Inter|Segoe|sans)/.test(f)), 'the look font family is measured: ' + fonts[fonts.length - 1]);
delete globalThis.OffscreenCanvas;

console.log('\ntest:dash-gen ' + n + ' checks passed');
