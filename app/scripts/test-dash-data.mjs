// DFS data gaps: the project queries behind the forms that drew only the shared sample before (scatter, time x location, network, Gantt strip,
// distribution of durations, materials Gantt, C12 Possible x Feasible, C42 scenario comparison). Node, no browser. Every value is checked
// against the schedule or the builder it reads, on the construction demo and the Riverside demo; an empty project or missing data gives a note.
// Usage: node scripts/test-dash-data.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import { CATALOGUE } from '../src/dashboard/catalogue.js';
import { evaluateQuery } from '../src/dashboard/query.js';
import { evaluateWidget, DEFAULT_FILTERS } from '../src/dashboard/board.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { materialSeries, normalizeMaterials } from '../src/workspace/logic/materials.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { threeVersions, setDur } from '../src/workspace/logic/riskScenarios.js';
import { elementData } from '../src/workspace/logic/dashboardCompose.js';
import { DEMO } from '../src/analysis/timecost/demo.js';
import { sampleResult } from '../src/dashboard/forms/sample.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const START = '2024-07-15', DAY0 = Date.UTC(2024, 6, 15);
const row = (id) => CATALOGUE.find(c => c.id === id).description.query;
const noted = (r, m) => ok(r.series.length === 0 && typeof r.note === 'string' && r.note.length > 0, m + ' (note: ' + r.note + ')');

// ---------------------------------------------------------------- the construction demo with a cost plan and materials (as test:dashboard)
const base = E.buildConstruction();
const F59 = { v: 1, materials: [{ id: 'M1', code: 'CON', name: 'Concrete', unit: 'm3', type: 'consumable', opening: 50 }, { id: 'M2', code: 'STL', name: 'Steel', unit: 't', type: 'consumable', opening: 10 }],
  entries: [{ id: 'N1', kind: 'activity', obj: 'A5', mat: 'M1', mode: 'fixed', qty: 40, timing: 'even' }, { id: 'N2', kind: 'activity', obj: 'A9', mat: 'M1', mode: 'fixed', qty: 60, timing: 'start' },
    { id: 'N3', kind: 'activity', obj: 'A11', mat: 'M2', mode: 'fixed', qty: 25, timing: 'finish' }],
  deliveries: [{ id: 'D1', mat: 'M1', date: '2024-08-20', qty: 80 }, { id: 'D2', mat: 'M2', date: '2024-09-10', qty: 30 }] };
const P = { ...base, ext: { F59 } }, cpm = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, cpm, { ...emptyInputs(), lumpSums }, null).per;
const ctx = { priced, startIso: START, day0: DAY0 };
const empty = { ...P, activities: [], ext: {} }, emptyCpm = E.solveCPM(empty);
const placed = P.activities.filter(a => cpm.S[a.id] !== undefined);

console.log('C18 time x location: crews through the locations of their activities');
{
  const r = evaluateQuery(P, cpm, row('C18'), ctx), work = placed.filter(a => a.dur > 0 && a.kind !== 'LOE');
  ok(r.indexed && r.series.length > 1, 'one line per crew (' + r.series.map(s => s.name).join(', ') + ')');
  eq(r.series.reduce((t, s) => t + s.pts.length, 0), 2 * work.length, 'every activity with a length draws its start and its finish');
  ok(/WBS is the location/.test(r.note), 'no location code: the note says the WBS is the location');
  const lab = P.resources.find(x => x.id === 'LAB'), a4 = r.series.find(s => s.name === (lab.name || 'LAB'));
  ok(a4 && a4.pts.some(q => q.t === cpm.S.A4 && q.label === P.activities.find(a => a.id === 'A4').wbs), 'A4 (labour books the most units) starts on its WBS line of the labour crew');
  const locs = [...new Set(work.slice().sort((a, b) => cpm.S[a.id] - cpm.S[b.id] || (a.id < b.id ? -1 : 1)).map(a => a.wbs))];
  for (const s of r.series) for (const q of s.pts) if (locs[q.v] !== q.label) ok(false, 'location index ' + q.v + ' is ' + q.label);
  ok(true, 'location indices follow the order work reaches each WBS');
  const coded = { ...P, ext: { ...P.ext, F16: { codeTypes: [{ id: 'Z', name: 'Zone', values: ['Zone A', 'Zone B'] }], codes: { A4: { Zone: 'Zone A' }, A5: { Zone: 'Zone B' } } } } };
  const c = evaluateQuery(coded, cpm, row('C18'), ctx);
  ok(!c.note && c.series.some(s => s.pts.some(q => q.label === 'Zone A')) && c.series.some(s => s.pts.some(q => q.label === 'Zone B')), 'a P6 code type named Zone gives the location (no WBS note)');
  noted(evaluateQuery(empty, emptyCpm, row('C18'), ctx), 'empty project: a note');
}

console.log('C33 network: activities and logic links in levels');
{
  const r = evaluateQuery(P, cpm, row('C33'), ctx), pts = r.series[0].pts, at = new Map(pts.map(q => [q.label, q]));
  eq(pts.length, placed.length, 'one node per scheduled activity');
  eq(at.get('A1').t, 0, 'the start milestone is on level 0');
  let links = 0;
  for (const a of placed) for (const x of a.preds || []) { links++; ok(at.get(a.id).t > at.get(x.id).t && at.get(x.id).to.includes(a.id), x.id + ' -> ' + a.id + ': a later level and a link'); }
  eq(pts.reduce((t, q) => t + q.to.length, 0), links, 'every logic link is drawn once');
  eq(pts.filter(q => q.crit).map(q => q.label).sort(), placed.filter(a => cpm.TF[a.id] <= 0).map(a => a.id).sort(), 'critical = total float 0 or less');
  const keys = new Set(pts.map(q => q.t + ':' + q.v)); eq(keys.size, pts.length, 'no two nodes share a level and row');
  const sub = evaluateQuery(P, cpm, { ...row('C33'), ids: ['A4', 'A7', 'A9'] }, ctx).series[0].pts;
  eq(sub.map(q => [q.label, q.t]), [['A4', 0], ['A7', 1], ['A9', 2]], 'chosen activities: their own levels and links only');
  noted(evaluateQuery(empty, emptyCpm, row('C33'), ctx), 'empty project: a note');
}

console.log('C34 Gantt strip: WBS summary bars, chosen activities, the baseline');
{
  const r = evaluateQuery(P, cpm, row('C34'), ctx), pts = r.series[0].pts, wbs = [...new Set(placed.map(a => a.wbs || '—'))];
  eq(pts.length, wbs.length, 'one bar per WBS');
  for (const w of wbs) { const xs = placed.filter(a => (a.wbs || '—') === w), b = pts.find(q => q.label === w);
    ok(b.t === Math.min(...xs.map(a => cpm.S[a.id])) && b.v === Math.max(...xs.map(a => cpm.F[a.id])), w + ': earliest start to latest finish'); }
  const ch = evaluateQuery(P, cpm, { source: 'activities', measure: 'gantt', ids: ['A7', 'A4'], period: 'day', cumulative: false }, ctx).series[0].pts;
  eq(ch.map(q => [q.label.split(' ')[0], q.t, q.v]), [['A4', cpm.S.A4, cpm.F.A4], ['A7', cpm.S.A7, cpm.F.A7]], 'chosen activities in start order, their own dates');
  const late = { S: { ...cpm.S }, F: { ...cpm.F } }; for (const k of Object.keys(late.S)) { late.S[k] -= 2; late.F[k] -= 2; }
  const bl = evaluateQuery(P, cpm, { ...row('C34'), baseline: 'baseline' }, { ...ctx, baseline: late });
  ok(bl.series.length === 2 && bl.series[0].dash && bl.series[0].pts[0].v === pts[0].v - 2, 'with a baseline: the baseline bars (dashed) above the current ones');
  ok(/baseline/.test(evaluateQuery(P, cpm, { ...row('C34'), baseline: 'baseline' }, ctx).note), 'baseline asked, none given: a note');
  noted(evaluateQuery(empty, emptyCpm, row('C34'), ctx), 'empty project: a note');
}

console.log('C12 Possible x Feasible: the CPM against the levelled plan on screen');
{
  const lev = E.airl(P, E.makeOrder(P, 'LST'));
  ok(lev.makespan >= cpm.makespan, 'the levelled plan is not shorter than the CPM');
  const desc = normalizeDescription(CATALOGUE.find(c => c.id === 'C12').description).value;
  const r = evaluateWidget(desc, DEFAULT_FILTERS, { project: P, schedule: cpm, shown: lev, ctx: { ...ctx, shown: lev } }); // state/dashboard.js puts the plan on screen in ctx.shown
  ok(!r.note && r.series.length === 2 && r.series[0].dash, 'two series, the possible one dashed (the strip baseline)');
  const w = r.series[1].pts[r.series[1].pts.length - 1], xs = placed.filter(a => (a.wbs || '—') === w.label);
  eq(w.v, Math.max(...xs.map(a => lev.F[a.id])), 'feasible bars read the levelled finishes');
  ok(r.series[1].pts.some((q, i) => q.v > r.series[0].pts.find(x => x.label === q.label).v) === (lev.makespan > cpm.makespan), 'a WBS finishes later when levelling stretches the plan');
  ok(/No levelled plan/.test(evaluateQuery(P, cpm, row('C12'), ctx).note), 'no levelled plan given: drawn with a note');
}

console.log('C11 materials Gantt: the days each material is used against the days it arrives');
{
  const r = evaluateQuery(P, cpm, row('C11'), ctx), ms = materialSeries(normalizeMaterials(F59), makeCtx(P, cpm, START), 'M1', Math.ceil(cpm.makespan));
  const need = r.series.find(s => s.name === 'Needed').pts.find(q => q.label === 'Concrete'), got = r.series.find(s => s.name === 'Arrival').pts.find(q => q.label === 'Concrete');
  eq(need.t, ms.cons.findIndex(v => v > 0), 'concrete is first needed on its first consumption day');
  eq(need.v, ms.cons.length - [...ms.cons].reverse().findIndex(v => v > 0), 'and last needed on its last one');
  eq(got.t, Math.round((Date.UTC(2024, 7, 20) - DAY0) / 86400000), 'concrete arrives on the delivery day D1');
  eq(r.series.find(s => s.name === 'Needed').pts.length, 2, 'both materials have a needed bar');
  eq(evaluateQuery({ ...P, ext: {} }, cpm, row('C11'), ctx).note, 'No materials entered (F59)', 'no materials: the F59 note');
}

console.log('C30 distribution: activities by duration and by resource units');
{
  const r = evaluateQuery(P, cpm, row('C30'), ctx).series[0];
  eq(r.pts.map(q => [q.label, q.v]), elementData({ type: 'histogram', source: 'duration', decimals: 9 }, { project: P }).rows.map(x => [x.label, x.value]), 'the custom page duration bins');
  eq(r.pts.reduce((t, q) => t + q.v, 0), P.activities.length, 'every activity counted once');
  const u = evaluateQuery(P, cpm, { ...row('C30'), measure: 'd_res' }, ctx).series[0];
  eq(u.pts.reduce((t, q) => t + q.v, 0), P.activities.filter(a => Object.values(a.req || {}).some(x => x > 0)).length, 'resource units: every activity that books a resource');
  const a3 = P.activities.find(a => a.id === 'A3'), k = Object.values(a3.req).reduce((t, x) => t + x, 0);
  ok(u.pts[k - 1].v >= 1 && u.pts[k - 1].label === String(k), 'A3 (' + k + ' units) counts in its bin');
  eq(evaluateQuery({ ...P, resources: [], activities: P.activities.map(a => ({ ...a, req: {} })) }, cpm, { ...row('C30'), measure: 'd_res' }, ctx).note, 'No resources in this project', 'no resources: a note');
  noted(evaluateQuery(empty, emptyCpm, row('C30'), ctx), 'empty project: a note');
}

console.log('C31 scatter: finish against cost per run, per scenario, else per activity');
{
  const r = evaluateQuery(P, cpm, row('C31'), ctx), s = r.series[0];
  ok(s.point && s.name === 'Activities', 'no runs or scenarios: one dot per priced activity');
  for (const q of s.pts) ok(q.t === cpm.F[q.label] && Math.abs(q.v - (priced[q.label].td || 0) - (priced[q.label].fixed || 0)) < 1e-9, q.label + ': its finish day and its planned cost');
  eq(s.pts.length, placed.filter(a => priced[a.id] && (priced[a.id].td || 0) + (priced[a.id].fixed || 0) > 0).length, 'every activity with a cost');
  eq(evaluateQuery(P, cpm, row('C31'), { ...ctx, priced: null }).note, 'No costs entered (F42)', 'no cost plan: the F42 note');
  const runs = [{ seed: 1, p: { 50: 100 }, cost: { 50: 900 } }, { seed: 2, p: { 50: 104 }, cost: { 50: 950 } }, { seed: 3, p: { 50: 99 } }];
  const m = evaluateQuery({ ...P, ext: { ...P.ext, F66: { runs } } }, cpm, row('C31'), { ...ctx, priced: null }).series[0], cal = P.calendars[P.defaultCal];
  eq(m.pts.map(q => [q.label, q.t, q.v]), [['seed 1', cal.workList[99] + 1, 900], ['seed 2', cal.workList[103] + 1, 950]], 'a dot per run with a cost P50: its P50 finish (working days on the calendar) against its cost P50');
  const sp = setDur(setDur(P, 'pes', 'A7', 15), 'opt', 'A7', 6), three = threeVersions(sp);
  const sc = evaluateQuery(sp, cpm, row('C31'), { ...ctx, priced: null }).series.find(x => x.name === 'Scenarios');
  eq(sc.pts.map(q => [q.label, q.v]), [['Optimistic', three.opt.cost], ['Most likely', three.exp.cost], ['Pessimistic', three.pes.cost]], 'one dot per F60 version, its cost');
  eq(sc.pts.map(q => q.t), ['opt', 'exp', 'pes'].map(w => cal.workList[three[w].wd - 1] + 1), 'its finish on the day grid');
  noted(evaluateQuery(empty, emptyCpm, row('C31'), ctx), 'empty project: a note');
}

console.log('C42 scenario comparison: finish and cost of the three F60 versions');
{
  eq(evaluateQuery(P, cpm, row('C42'), ctx).note, 'No optimistic or pessimistic scenario entered (F60)', 'no F60 data: the F60 note');
  const sp = setDur(setDur(P, 'pes', 'A7', 15), 'opt', 'A7', 6), three = threeVersions(sp), r = evaluateQuery(sp, cpm, row('C42'), ctx);
  eq(r.series[0].pts.map(q => [q.label, q.v]), [['Optimistic', three.opt.wd], ['Most likely', three.exp.wd], ['Pessimistic', three.pes.wd]], 'finish in working days per version (ranked bars read series 0)');
  ok(three.opt.wd < three.exp.wd && three.exp.wd < three.pes.wd, 'A7 is critical: shorter optimistic, longer pessimistic finish');
  eq(r.series[1].pts.map(q => q.v), [three.opt.cost, three.exp.cost, three.pes.cost], 'cost per version');
}

console.log('AD-70: the 6 forms draw the project, never the sample fixture');
{
  const sp = setDur(setDur(P, 'pes', 'A7', 15), 'opt', 'A7', 6), vals = (r) => r.series.map(x => x.pts.map(q => [q.t, q.v]));
  for (const [id, proj] of [['C31', P], ['C18', P], ['C33', P], ['C34', P], ['C30', P], ['C42', sp]]) {
    const c = CATALOGUE.find(x => x.id === id), r = evaluateQuery(proj, cpm, c.description.query, ctx);
    ok(r.series.length && JSON.stringify(vals(r)) !== JSON.stringify(vals(sampleResult(c.description.form))), id + ' ' + c.description.form + ': project values, not the fixture');
    noted(evaluateQuery(empty, emptyCpm, c.description.query, ctx), id + ' empty project: a note, no sample');
  }
  // size cap: a wide network keeps the critical path and its direct neighbours, and says so
  const N = 400, big = { ...P, activities: [{ id: 'S', name: 'S', dur: 1, preds: [] }, ...Array.from({ length: N }, (_, i) => ({ id: 'X' + i, name: 'X' + i, dur: i === 0 ? 50 : 1 + (i % 5), preds: [{ id: 'S', type: 'FS', lag: 0 }] })),
    { id: 'E', name: 'E', dur: 1, preds: Array.from({ length: N }, (_, i) => ({ id: 'X' + i, type: 'FS', lag: 0 })) }], ext: {} };
  const bc = E.solveCPM(big), nw = evaluateQuery(big, bc, row('C33'), {}), ids = nw.series[0].pts.map(q => q.label);
  ok(/402 activities: showing the critical path and its neighbours only/.test(nw.note || ''), 'a large network says what it shows (' + nw.note + ')');
  eq(ids.length, 200, 'capped at 200 nodes');
  ok(['S', 'X0', 'E'].every(x => ids.includes(x)), 'the whole critical path S - X0 - E is kept');
  ok(ids.every(x => ['S', 'X0', 'E'].includes(x) || bc.TF[x] > 0), 'the rest are its neighbours (off the path)');
  ok(nw.series[0].pts.every(q => q.to.every(t => ids.includes(t))), 'links point only at shown nodes');
}

console.log('Riverside demo: the same forms on a 30-activity WBS schedule with progress');
{
  const R = DEMO.project, rc = E.solveCPM(R), wbs = [...new Set(R.activities.map(a => a.wbs))];
  const tl = evaluateQuery(R, rc, row('C18'), {});
  eq(tl.series.map(s => s.name), ['Site crew'], 'one crew (the demo books CREW on every activity)');
  eq([...new Set(tl.series[0].pts.map(q => q.label))].sort(), wbs.slice().sort(), 'six WBS locations');
  const nw = evaluateQuery(R, rc, row('C33'), {}).series[0].pts;
  eq(nw.length, 30, '30 nodes');
  ok(nw.find(q => q.label === 'A1300').t === Math.max(...nw.map(q => q.t)), 'Handover sits on the last level');
  ok(nw.find(q => q.label === 'A1300').crit, 'Handover is critical');
  const gs = evaluateQuery(R, rc, row('C34'), {}).series[0].pts;
  eq(gs.map(q => q.label), wbs, 'one bar per WBS in start order');
  eq(evaluateQuery(R, rc, row('C30'), {}).series[0].pts.reduce((t, q) => t + q.v, 0), 30, '30 activities in the duration bins');
  eq(evaluateQuery(R, rc, row('C31'), {}).note, 'No costs entered (F42)', 'the demo has no cost plan: the scatter says so, no invented money');
  eq(evaluateQuery(R, rc, row('C42'), {}).note, 'No optimistic or pessimistic scenario entered (F60)', 'no scenarios: a note');
  eq(evaluateQuery(R, rc, row('C11'), {}).note, 'No materials entered (F59)', 'no materials: a note');
}

console.log('the forms draw the project results (server-rendered, as test:dash-forms draws the sample)');
{
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.dfs-data-')), entry = join(tmp, 'e.jsx'), out = join(tmp, 'o.mjs'); // inside node_modules: the bundle finds react
  try {
    writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { FORM_DRAW } from ${JSON.stringify(join(here, '../src/dashboard/forms/index.js').replace(/\\/g, '/'))};
export default (form, p) => renderToStaticMarkup(React.createElement(FORM_DRAW[form], { onMark() {}, fmtT: (t) => 'd' + t, fmtD: (t) => 'd' + t, ...p }));`);
    await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
    const { default: draw } = await import(pathToFileURL(out).href), size = { w: 460, h: 220, fs: { tick: 11, tx: 11, lg: 11, bar: 11 } };
    const R = DEMO.project, rc = E.solveCPM(R), lev = E.airl(P, E.makeOrder(P, 'LST'));
    for (const [id, proj, sch, c] of [['C11', P, cpm, ctx], ['C12', P, cpm, { ...ctx, shown: lev }], ['C18', P, cpm, ctx], ['C18', R, rc, {}], ['C30', P, cpm, ctx], ['C31', P, cpm, ctx], ['C33', P, cpm, ctx], ['C33', R, rc, {}], ['C34', R, rc, {}]]) {
      const d = normalizeDescription(CATALOGUE.find(x => x.id === id).description).value, res = evaluateQuery(proj, sch, d.query, c), html = draw(d.form, { desc: d, res, size, dataDay: proj.dataDate | 0 });
      ok(html.includes('data-form="' + d.form + '"') || html.includes(d.form), id + ' on ' + (proj === R ? 'Riverside' : 'construction') + ': the ' + d.form + ' drawing renders');
      ok(!/NaN|Infinity/.test(html), id + ': no NaN or Infinity in the drawing');
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log('AD-60..63: bridge, stage bar, status strip and MTA on the project');
{
  const wf = (r) => r.series[0].pts, steps = (r) => wf(r).filter(q => !q.total).reduce((t, q) => t + q.v, 0);
  // AD-60 finish bridge: baseline finish (0) -> the change per WBS on the critical path -> forecast finish, relative to the baseline
  const crit = placed.filter(a => a.dur > 0 && cpm.TF[a.id] <= 0)[1], late = { ...P, activities: P.activities.map(a => (a.id === crit.id ? { ...a, dur: a.dur + 5 } : a)) }, lc = E.solveCPM(late);
  const fb = evaluateQuery(late, lc, row('C49'), { ...ctx, baseline: { S: cpm.S, F: cpm.F } }), moved = lc.makespan - cpm.makespan;
  ok(moved > 0 && wf(fb)[0].total && wf(fb)[0].v === 0 && wf(fb).at(-1).total, 'finish bridge: opens on the baseline finish and closes on the forecast');
  ok(Math.abs(steps(fb) - moved) < 1e-9 && Math.abs(wf(fb).at(-1).v - moved) < 1e-9, 'finish bridge: the steps sum to the forecast finish (+' + moved + ' d)');
  const grew = (lc.F[crit.id] - lc.S[crit.id]) - (cpm.F[crit.id] - cpm.S[crit.id]);
  ok(grew >= 5 && wf(fb).some(q => q.label === crit.wbs && q.v === grew), 'finish bridge: the longer activity shows on its WBS (+5 wd = +' + grew + ' calendar d)');
  noted(evaluateQuery(late, lc, row('C49'), ctx), 'finish bridge without a baseline: a note');
  noted(evaluateQuery(P, cpm, row('C50'), ctx), 'cost bridge without actual cost: a note');
  noted(evaluateQuery(P, cpm, row('C50'), {}), 'cost bridge without costs: a note');
  noted(evaluateQuery(P, cpm, row('C51'), ctx), 'cash bridge without financing: a note');
  // AD-61 stage bar: stage totals equal the register count; the age over 14 d at the data date
  const REG = { stages: ['Raised', 'With designer', 'Answered', 'Closed'], items: [
    ...Array.from({ length: 6 }, (_, i) => ({ id: 'R' + i, kind: 'RFI', stage: 'With designer', opened: i * 5 })), { id: 'R9', kind: 'RFI', stage: 'Closed', opened: 1 },
    { id: 'S1', kind: 'Submittal', stage: 'Raised', opened: 20 }, { id: 'X', kind: 'RFI', stage: 12, opened: 'bad' }, null] };
  const reg = { ...P, dataDate: 30, ext: { ...P.ext, REG } }, sb = evaluateQuery(reg, cpm, row('C52'), ctx), pts = sb.series[0].pts;
  eq(pts.map(q => q.label), REG.stages, 'stage bar: one bar per stage in the register order');
  eq(pts.reduce((t, q) => t + q.v, 0), 8, 'stage bar: totals equal the register count (8 good rows; the malformed rows are skipped)');
  eq(pts[1].over, 4, 'stage bar: 4 RFIs with the designer over 14 d at day 30 (opened 0, 5, 10, 15)');
  eq(evaluateQuery(reg, cpm, { ...row('C52'), measure: 'RFI' }, ctx).series[0].pts.reduce((t, q) => t + q.v, 0), 7, 'stage bar: measure RFI counts the RFIs only');
  noted(evaluateQuery(P, cpm, row('C52'), ctx), 'stage bar without a register: a note');
  // AD-62 status strip: per WBS the share done / in progress / not started, summing to 100
  const R = DEMO.project, rc = E.solveCPM(R), st = evaluateQuery(R, rc, row('C53'), {});
  eq(st.series.map(x => x.name), ['Done', 'In progress', 'Not started'], 'status strip: three shares');
  for (let i = 0; i < st.series[0].pts.length; i++) { const t = st.series.reduce((u, x) => u + x.pts[i].v, 0); ok(Math.abs(t - 100) < 1e-9, 'status strip ' + st.series[0].pts[i].label + ': shares sum to 100'); }
  ok(st.series[0].pts.some(q => q.v > 0) && st.series[2].pts.some(q => q.v > 0), 'status strip: the demo has done and not-started work');
  noted(evaluateQuery(empty, emptyCpm, row('C53'), ctx), 'status strip on an empty project: a note');
  // AD-63 MTA: forecast of each milestone per stored version, the current plan last; fewer than 2 versions = a note (no invented history)
  const ms = placed.filter(a => a.dur === 0), shift = (S, d) => Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v + d]));
  const versions = [{ label: 'Upd 1', report: 0, S: shift(cpm.S, -4) }, { label: 'Upd 2', report: 10, S: shift(cpm.S, -2) }], cur = { ...P, dataDate: 20 };
  const mta = evaluateQuery(cur, cpm, row('C54'), { ...ctx, versions });
  ok(mta.series.length >= 1 && mta.series.every(x => ms.some(a => a.name === x.name || a.id === x.name)), 'MTA: one line per milestone');
  const m0 = mta.series[0], a0 = ms.find(a => a.name === m0.name || a.id === m0.name);
  eq(m0.pts.map(q => [q.t, q.v]), [[0, cpm.S[a0.id] - 4], [10, cpm.S[a0.id] - 2], [20, cpm.S[a0.id]]], 'MTA: x = report date, y = forecast; the current plan is the last point');
  noted(evaluateQuery(cur, cpm, row('C54'), { ...ctx, versions: versions.slice(0, 1) }), 'MTA with one stored version: a note');
  noted(evaluateQuery(cur, cpm, row('C54'), ctx), 'MTA without stored versions: a note');
}

console.log('AD-60 cost and cash bridges on real actual cost and funding');
{
  const BAC = Object.values(priced).reduce((t, c) => t + (c.td || 0) + (c.fixed || 0), 0), wf = (r) => r.series[0].pts;
  // 7 activities with actual cost booked in a period that finished on day 20, read at a data date of day 30
  const done = placed.filter(a => a.dur > 0).slice(0, 7), F34 = { archive: [{ id: 1, finish: '2024-08-04', rows: done.map((a, k) => ({ id: a.id, actualCost: 10 + k })) }] };
  const AC = done.reduce((t, a, k) => t + 10 + k, 0), cp = { ...P, dataDate: 30, ext: { ...P.ext, F34 } };
  const r = evaluateQuery(cp, cpm, row('C50'), ctx), pts = wf(r);
  const { evaPane } = await import('../src/workspace/logic/ganttPanes.js'), ep = evaPane(cp, cpm, priced, { startIso: START, day0: DAY0 });
  const at = (n) => { let v = null; for (const q of ep.series.find(x => x.name === n).pts) if (q.t <= 30) v = q.v; return v; }, EV = at('EV') || 0;
  eq(pts.map(q => [q.label, !!q.total]), [['Budget (BAC)', true], ['Overrun to date (AC − EV)', false], ['Forecast (EAC)', true]], 'cost bridge: BAC, overrun, EAC');
  ok(Math.abs(at('AC') - AC) < 1e-9, 'the archive gives AC ' + AC);
  ok(Math.abs(pts[0].v - BAC) < 1e-9 && Math.abs(pts[1].v - (AC - EV)) < 1e-9, 'cost bridge: BAC ' + BAC.toFixed(2) + ' and AC − EV ' + (AC - EV).toFixed(2));
  ok(Math.abs(pts[2].v - (BAC + AC - EV)) < 1e-9 && Math.abs(pts[0].v + pts[1].v - pts[2].v) < 1e-9, 'cost bridge: EAC = BAC + AC − EV, the steps sum exactly');
  // two funding tranches: funding, expense, balance; the balance closes the bridge
  const F64 = { tranches: [{ date: '2024-07-15', amount: 200 }, { date: '2024-09-01', amount: 150 }] }, fp = { ...P, ext: { ...P.ext, F64 } };
  const c = wf(evaluateQuery(fp, cpm, row('C51'), ctx));
  eq(c.map(q => [q.label, !!q.total]), [['Funding', false], ['Expense', false], ['Balance', true]], 'cash bridge: funding, expense, balance');
  ok(c[0].v === 350 && c[1].v < 0 && Math.abs(-c[1].v - BAC) < 1e-6, 'cash bridge: funding 350, expense −' + (-c[1].v).toFixed(2) + ' (the whole cost plan)');
  ok(Math.abs(c[0].v + c[1].v - c[2].v) < 1e-9, 'cash bridge: the steps sum exactly to the balance ' + c[2].v.toFixed(2));
}

console.log('determinism');
{
  const ids = ['C11', 'C12', 'C18', 'C30', 'C31', 'C33', 'C34', 'C42'], run = () => JSON.stringify(ids.map(id => evaluateQuery(P, cpm, row(id), ctx)));
  eq(run(), run(), 'the new rows evaluate twice to the same answer');
}

console.log('test-dash-data: ' + n + ' checks passed');
