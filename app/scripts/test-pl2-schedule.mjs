// PlanLab wave 2 (pl2-schedule): proofs for the Schedule view rows (GNT, window F84) and the Health checks rows (HCK, window F85). Node, no browser.
// Usage: node scripts/test-pl2-schedule.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as V from '../src/workspace/logic/scheduleView.js';
import { dataDateLine } from '../src/analysis/gantt/timescale.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const p0 = E.buildConstruction();
const cl = (p) => ({ ...JSON.parse(JSON.stringify({ ...p, calendars: undefined })), calendars: p0.calendars });
const plan = (p) => ({ project: p, res: E.solveCPM(p) });
const fmt = (d) => 'D' + d;

console.log('GNT-004 Change column, GNT-005 changed rows');
{
  const ref = plan(cl(p0)), ed = cl(p0), crit = ed.activities.find(a => a.dur > 0 && ref.res.critical.has(a.id));
  crit.dur += 3;
  const cur = plan(ed), rows = V.changeRows(cur, ref, fmt), r = rows.find(x => x.id === crit.id);
  const cal = ed.calendars[crit.cal || ed.defaultCal];
  eq([r.dS, r.dF], [0, 3], 'a critical activity 3 wd longer: start 0, finish +3 working days');
  eq([r.start.text, r.finish.text, r.finish.arrow, r.finish.tone], ['0.0', '+3.0', '↑', 'late'], 'GNT-004: one decimal, sign, arrow');
  ok(cur.res.F[crit.id] - ref.res.F[crit.id] >= 3 && r.dF === E.wdBetween(cal, ref.res.F[crit.id], cur.res.F[crit.id]), 'the delta is working days of the activity calendar, not elapsed days');
  eq([r.dot, r.bold, r.durText], ['green', { start: false, finish: true, dur: true }, (crit.dur - 3) + ' → ' + crit.dur], 'GNT-005: green dot, changed values bold, old → new duration');
  ok(r.startText === fmt(ref.res.S[crit.id]) && r.finishText === fmt(ref.res.F[crit.id] - 1) + ' → ' + fmt(cur.res.F[crit.id] - 1), 'old → new dates only where the date moved');
  eq(r.ghost, { S: ref.res.S[crit.id], F: ref.res.F[crit.id] }, 'a moved row carries its ghost bar');
  const same = rows.filter(x => !x.changed);
  ok(same.length > 0 && same.every(x => x.dot === null && x.ghost === null && x.start.text === '0.0' && !x.bold.start && !x.bold.finish), 'unchanged rows: no dot, nothing bold, no ghost');
  ok(V.changeRows(ref, ref, fmt).every(x => !x.changed), 'a plan against itself has no changed row');
  const early = cl(p0); early.activities.find(a => a.id === crit.id).dur = Math.max(1, crit.dur - 5);
  const er = V.changeRows(plan(early), ref, fmt).find(x => x.id === crit.id);
  ok(er.dF < 0 && er.finish.text[0] === '−' && er.finish.arrow === '↓' && er.finish.tone === 'early', 'an earlier finish is negative with a down arrow');
  eq(V.fmtDelta(1.25).text, '+1.3', 'fractional deltas keep one decimal'); eq(V.fmtDelta(null).text, '', 'no reference = empty cell');
  eq(V.wdDelta(null, 4, 9), 5, 'no calendar falls back to elapsed days');
}

console.log('GNT-008 data date line');
{
  const l0 = dataDateLine(0, 7, fmt), l9 = dataDateLine(9, 7, fmt);
  ok(l0 && l0.x === 0 && l0.label === 'DD D0', 'the line is drawn at day 0 when the schedule has no status yet');
  ok(l9.x === 63 && dataDateLine(-1, 7, fmt) === null && dataDateLine(null, 7, fmt) === null, 'it follows the data date; no data date = no line');
}

console.log('GNT-016 critical path comparison');
{
  const A = plan(cl(p0)), ed = cl(p0);
  const slack = ed.activities.filter(a => a.dur > 0 && !A.res.critical.has(a.id)).sort((x, y) => A.res.TF[x.id] - A.res.TF[y.id])[0];
  slack.dur += A.res.TF[slack.id] + 40; // far past its float: it takes the critical path over
  const B = plan(ed), c = V.critCompare(A, B);
  ok(c.rows.find(r => r.id === slack.id).mark === 'added' && c.counts.added >= 1, 'an activity critical only in B is marked added');
  ok(c.counts.removed >= 1 && c.rows.filter(r => r.mark === 'removed').every(r => A.res.critical.has(r.id) && !B.res.critical.has(r.id)), 'critical only in A is marked removed');
  ok(c.counts.both >= 1 && c.rows.filter(r => r.mark === 'both').every(r => r.inA && r.inB), 'on both paths is marked both');
  eq([c.counts.a, c.counts.b], [[...A.res.critical].length, [...B.res.critical].length], 'the A and B lists are the two critical paths');
  ok(c.counts.both + c.counts.added + c.counts.removed === c.rows.length && c.rows.every((r, i) => i === 0 || B.res.S[c.rows[i - 1].id] <= B.res.S[r.id]), 'every row has one mark; rows in start order');
  const s = V.critCompare(A, A); ok(s.counts.added === 0 && s.counts.removed === 0 && s.counts.both === s.rows.length, 'the same plan twice: everything on both');
}

console.log('GNT-020 fragnet, GNT-021 ghost bars + Change, GNT-022 finish shift');
{
  const before = plan(cl(p0)), host = cl(p0);
  const crit = host.activities.filter(a => a.dur > 0 && before.res.critical.has(a.id)).sort((x, y) => before.res.S[x.id] - before.res.S[y.id]);
  const pred = crit[1], succ = host.activities.find(a => before.res.critical.has(a.id) && (a.preds || []).some(l => l.id === pred.id));
  host.activities.push({ id: 'FR1', name: 'Delay event: notice', dur: 8, preds: [{ id: pred.id, type: 'FS', lag: 0 }], req: {}, cal: pred.cal, wbs: 'Delay event' },
    { id: 'FR2', name: 'Delay event: rework', dur: 10, preds: [{ id: 'FR1', type: 'FS', lag: 0 }], req: {}, cal: pred.cal, wbs: 'Delay event' });
  succ.preds = [...succ.preds, { id: 'FR2', type: 'FS', lag: 0 }];
  const after = plan(host), v = V.fragnetView(before, after, fmt, 'd');
  eq(v.fragIds, ['FR1', 'FR2'], 'GNT-020: the inserted activities are the fragnet group');
  ok(v.bars.filter(b => b.tag === 'fragnet').length === 2 && v.bars.filter(b => b.fill === 'fragnet').every(b => v.fragIds.includes(b.id)) && v.bars.find(b => b.id === pred.id).fill !== 'fragnet', 'distinct fill and a fragnet tag on exactly those bars');
  eq(v.tieIns.map(t => t.from + '>' + t.to + ':' + t.color).sort(), [pred.id + '>FR1:tie', 'FR2>' + succ.id + ':tie'].sort(), 'tie-in links (host to fragnet, fragnet to host) in their own colour; the inner link is not a tie-in');
  const shift = E.wdBetween(host.calendars[succ.cal || host.defaultCal], before.res.S[succ.id], after.res.S[succ.id]);
  const row = v.affected.find(r => r.id === succ.id);
  ok(shift === 18 && row.dS === 18 && row.start.text === '+18.0', 'GNT-021: the Change column shows the shift of an affected activity (' + shift + ' wd)');
  eq(row.ghost, { S: before.res.S[succ.id], F: before.res.F[succ.id] }, 'its ghost bar is the pre-insertion position');
  ok(v.affected.length > 1 && v.affected.every(r => r.ghost && !v.fragIds.includes(r.id) && after.res.S[r.id] !== before.res.S[r.id] | after.res.F[r.id] !== before.res.F[r.id]), 'every affected activity is listed, fragnet rows are not');
  ok(!v.affected.some(r => r.id === pred.id), 'an activity upstream of the insertion is not affected');
  eq([v.finish.label, v.finish.tone, v.finish.days], ['+' + (after.res.makespan - before.res.makespan) + ' d', 'late', after.res.makespan - before.res.makespan], 'GNT-022: the finish milestone shows its shift');
  ok(v.finish.id === [...host.activities].sort((x, y) => after.res.F[y.id] - after.res.F[x.id] || (x.id < y.id ? -1 : 1))[0].id, 'the shift sits on the activity that finishes the project');
  ok(v.fragIds.every(id => v.finish.newlyCritical.includes(id)) && v.bars.filter(b => b.recoloured).every(b => after.res.critical.has(b.id) && !before.res.critical.has(b.id)), 'the critical path recolours: newly critical bars are flagged');
}

console.log('GNT-014 search');
{
  const kinds = (q) => [...new Set(V.searchSchedule(p0, q).map(h => h.kind))].sort();
  const a = p0.activities[5];
  ok(V.searchSchedule(p0, a.name.toUpperCase()).some(h => h.kind === 'activity' && h.id === a.id) && V.searchSchedule(p0, a.id).some(h => h.id === a.id), 'activities by name (any case) and id');
  const code = V.searchSchedule(p0, a.codes[1]).find(h => h.kind === 'code');
  ok(code && code.ids.includes(a.id) && code.ids.every(id => p0.activities.find(x => x.id === id).codes.includes(a.codes[1])), 'activity codes: the hit lists its activities');
  const r = p0.resources[0], rh = V.searchSchedule(p0, r.name).find(h => h.kind === 'resource');
  ok(rh && rh.id === r.id && rh.ids.length > 0 && rh.ids.every(id => p0.activities.find(x => x.id === id).req[r.id] > 0), 'resources by name: the activities that use it');
  const wh = V.searchSchedule(p0, a.wbs.slice(0, 6)).find(h => h.kind === 'wbs');
  ok(wh && wh.ids.includes(a.id), 'WBS');
  ok(kinds('a').length === 4, 'one box searches all four'); eq(V.searchSchedule(p0, '  '), [], 'blank query = no hits'); eq(V.searchSchedule(p0, 'zzzz-none'), [], 'no match = no hits');
}

console.log('GNT-015 left views');
{
  eq(V.LEFT_VIEWS, ['activities', 'resources', 'roles', 'wbs', 'codes', 'udfs'], 'the six left views');
  const p = cl(p0); p.resources[0].role = 'Crew'; p.resources[1].role = 'Plant';
  p.ext = { F49: { fields: [{ id: 'zone', name: 'Zone' }], values: { [p.activities[0].id]: { zone: 'North' }, [p.activities[1].id]: { zone: 'North' } } } };
  const all = p.activities.map(a => a.id), cover = (g) => all.every(id => g.some(x => x.ids.includes(id)));
  for (const k of V.LEFT_VIEWS) ok(cover(V.leftView(p, k)), k + ': every activity is in a group');
  eq(V.leftView(p, 'activities').length, 1, 'Activities: one flat list');
  ok(V.leftView(p, 'wbs').length === new Set(p.activities.map(a => a.wbs || '')).size, 'WBS: one group per WBS node');
  const lab = V.leftView(p, 'resources').find(g => g.key === p.resources[0].id);
  ok(lab.label === p.resources[0].name && lab.ids.every(id => p.activities.find(a => a.id === id).req[p.resources[0].id] > 0), 'Resources: the activities of each resource');
  ok(V.leftView(p, 'roles').some(g => g.key === 'Crew') && V.leftView(p, 'roles').some(g => g.key === 'Plant'), 'Roles: grouped by the role of the assigned resources');
  ok(V.leftView(p, 'codes').some(g => g.key === p.activities[5].codes[0]), 'Codes: grouped by activity code');
  const u = V.leftView(p, 'udfs'); ok(u[0].label === 'Zone: North' && u[0].ids.length === 2 && u[u.length - 1].key === '', 'UDFs: grouped by user field value, the rest last');
  eq(V.leftView(p, 'nope'), [], 'unknown view = empty');
}

console.log('GNT-012 Effort and Cost cards');
{
  const ref = plan(cl(p0)), ed = cl(p0), a = ed.activities.find(x => x.dur > 0 && Object.keys(x.req || {}).length && ref.res.critical.has(x.id));
  const units = Object.values(a.req).reduce((s, x) => s + x, 0); a.dur += 2;
  const cur = plan(ed), [ef, co] = V.kpiCards(E, cur, ref), [ef0, co0] = V.kpiCards(E, ref);
  eq([ef.key, co.key], ['effort', 'cost'], 'two cards');
  ok(ef.value === ef0.value + 2 * units && ef.delta === 2 * units, 'Effort (resource unit-days) follows the reschedule');
  ok(co.value === E.computeCosts(ed, cur.res).total && co.delta === co.value - co0.value && co.delta !== 0, 'Cost is the engine total and moves with it');
  ok(ef0.delta === null && co0.delta === null, 'no reference = no delta');
}

console.log('GNT-017 row window at 1,000,000 rows');
{
  const N = 1e6, w = V.rowWindow(N, 24, 12e6, 600);
  eq(w, { from: 499992, to: 500033, padTop: 499992 * 24, padBottom: (N - 500033) * 24 }, 'only the rows in view (+8 each side) are drawn');
  ok(w.padTop + (w.to - w.from) * 24 + w.padBottom === N * 24, 'the scroll height stays that of all rows');
  eq([V.rowWindow(N, 24, 0, 600).from, V.rowWindow(N, 24, N * 24, 600).to, V.rowWindow(0, 24, 0, 600)], [0, N, { from: 0, to: 0, padTop: 0, padBottom: 0 }], 'clamped at both ends and when empty');
  const ids = new Int32Array(N).map((_, i) => i); let drawn = 0; const t0 = performance.now();
  for (let top = 0; top < N * 24; top += 240000) { const x = V.rowWindow(N, 24, top, 600); drawn = Math.max(drawn, ids.subarray(x.from, x.to).length); }
  const ms = (performance.now() - t0) / 100;
  ok(drawn <= 42 && ms < 4, '100 scroll positions over 1M rows: at most ' + drawn + ' rows per frame, ' + ms.toFixed(3) + ' ms each (frame budget 16 ms)');
}

console.log('GNT-019 grid keys');
{
  let s = { row: 0, n: 3, editing: false };
  const press = (k) => { const r = V.gridKey(s, k); s = r.state; return r; };
  press('Down'); press('Down'); press('Down'); eq(s.row, 2, 'arrows move the selection, clamped at the last row');
  press('Up'); eq(s.row, 1, 'Up');
  ok(press('Enter').state.editing, 'Enter edits');
  press('Down'); eq(s.row, 1, 'arrows do not move the row while editing');
  ok(press('Esc').cancel && !s.editing, 'Esc cancels the edit');
  press('Enter'); ok(press('Enter').commit && !s.editing, 'Enter commits the edit');
  ok(press('Ctrl+Z').undo, 'Ctrl+Z asks for undo'); press('Enter'); ok(!press('Ctrl+Z').undo, 'while editing Ctrl+Z belongs to the text box');
  ok(!V.gridKey({ row: 0, n: 0, editing: false }, 'Enter').state.editing, 'an empty grid has nothing to edit');
}

// A workspace window bundled with esbuild and rendered to static markup against a stub app (no browser).
const { build } = await import('esbuild');
const { readFileSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
const { join, dirname } = await import('node:path');
const { fileURLToPath, pathToFileURL } = await import('node:url');
const { makeApi } = await import('../src/workspace/api.js');
const strings = (await import('../src/i18n/ws/pl2s.json', { with: { type: 'json' } })).default;
await import('../src/i18n/ws/register.js');
const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl2s-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const winPath = (id) => join(here, '../src/workspace/windows/' + id + (id === 'F84' ? 'Window.tsx' : 'Window.jsx'));
const winKeys = (id) => [...new Set([...readFileSync(winPath(id), 'utf8').matchAll(/ws\.pl2s\.[a-z_0-9]+/g)].map(m => m[0]))].filter(k => !k.endsWith('_'));
async function ssr(id) {
  const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
  const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /\.jsx?$/ }, a => { const t = readFileSync(a.path, 'utf8'); return t.includes('import.meta.glob(') ? { contents: t.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null; }); } };
  const entry = join(tmp, id + '.jsx'), out = join(tmp, id + '.mjs');
  writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${JSON.stringify(winPath(id).replace(/\\/g, '/'))};
export default (api, props) => renderToStaticMarkup(React.createElement(W, { api, props }));`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [css, glob], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
  return (await import(pathToFileURL(out).href)).default;
}
const HDYN = ['fail', 'warn', 'pass', 'none'].map(k => 'sev_' + k).concat(['htab_find', 'htab_extra', 'htab_prog', 'htab_review', 'htab_own', 'htab_all', 'v_real', 'v_expected'], ['open_start', 'open_finish', 'dangling', 'leads', 'lags', 'hard', 'high_float', 'neg_float', 'missing_logic', 'oos', 'loops'].map(k => 'x_' + k)).map(k => 'ws.pl2s.' + k);

console.log('S03 Review edits: hunks, keep and undo, guards');
{
  const Rv = await import('../src/workspace/logic/boardsReview.js');
  const base = cl(p0), draft = cl(p0), cal = base.calendars;
  const act = draft.activities.filter(x => x.dur > 2);
  act[0].dur += 2; act[1].dur += 3; draft.activities.push({ id: 'NEW1', name: 'Added', dur: 2, preds: [{ id: act[0].id, type: 'FS', lag: 0 }], req: {}, cal: act[0].cal });
  const h = Rv.hunksOf(base, draft);
  ok(h.length === 3 && h.find(x => x.id === act[0].id).fields[0].after === act[0].dur && h.find(x => x.id === 'NEW1').kind === 'added', 'one hunk per changed or added activity, with before and after');
  const k1 = Rv.keptProject(base, draft, new Set([act[1].id, 'NEW1']));
  ok(k1.activities.length === base.activities.length && k1.activities.find(x => x.id === act[1].id).dur === base.activities.find(x => x.id === act[1].id).dur && k1.activities.find(x => x.id === act[0].id).dur === act[0].dur, 'an undone hunk goes back to the live activity, an undone addition leaves');
  const gone = cl(p0); gone.activities = gone.activities.filter(x => x.id !== base.activities[base.activities.length - 1].id);
  ok(Rv.hunksOf(base, gone)[0].kind === 'removed' && Rv.keptProject(base, gone, new Set(Rv.hunksOf(base, gone).map(x => x.id))).activities.length === base.activities.length, 'an undone removal comes back');
  const imp = Rv.impactOf(E, base, k1);
  ok(imp.ok && imp.finish[1] >= imp.finish[0] && imp.critical.length === 2 && imp.overDays.length === 2, 'impact: finish, critical and over-capacity days, before and after');
  const loop = cl(p0), [x, y] = [loop.activities[1], loop.activities[2]]; x.preds = [...x.preds, { id: y.id, type: 'FS', lag: 0 }]; y.preds = [...y.preds, { id: x.id, type: 'FS', lag: 0 }];
  ok(Rv.guardsOf(base, loop).loops > 0 && Rv.guardsOf(base, base).loops === 0, 'guards: a loop counts');
  ok(Rv.guardsOf(base, draft).openEnds === 1 && cal, 'guards: a new open end counts once');
  ok(!Rv.impactOf(E, base, loop).ok, 'impact: a draft that cannot solve says so');
}
console.log('F84 window (server-rendered against the real engine)');
{
  const render = await ssr('F84');
  const used = [...winKeys('F84'), ...winKeys('F85'), ...HDYN];
  const dyn = [...V.LEFT_VIEWS.map(k => 'view_' + k), 'kind_activity', 'kind_code', 'kind_resource', 'kind_wbs', 'mark_both', 'mark_added', 'mark_removed', 'kpi_effort', 'kpi_cost'].map(k => 'ws.pl2s.' + k);
  eq([...used, ...dyn].filter(k => !(k in strings.en && k in strings.id)), [], 'every string of the window exists in English and Indonesian');
  eq(Object.keys(strings.en).filter(k => !used.includes(k) && !dyn.includes(k)), [], 'no unused string');

  const before = cl(p0), host = cl(p0), bres = E.solveCPM(before);
  const crit = host.activities.filter(a => a.dur > 0 && bres.critical.has(a.id)).sort((x, y) => bres.S[x.id] - bres.S[y.id]);
  const pred = crit[1], succ = host.activities.find(a => bres.critical.has(a.id) && (a.preds || []).some(l => l.id === pred.id));
  host.activities.push({ id: 'FR1', name: 'Delay event', dur: 18, preds: [{ id: pred.id, type: 'FS', lag: 0 }], req: {}, cal: pred.cal, wbs: 'Delay event' });
  succ.preds = [...succ.preds, { id: 'FR1', type: 'FS', lag: 0 }];
  const app = (project, extra = {}) => ({ project, E, state: { role: 'planner', selection: succ.id }, scenarios: [], fmtDate: (d) => 'D' + d, setState() {}, ...extra });
  const html = (a, props) => render(makeApi(a), props);
  const count = (s, re) => (s.match(re) || []).length;
  const none = html(app(host));
  { const sc = { id: 's1', name: 'Longer', project: cl(host) }; sc.project.activities[1].dur += 2;
    const rv = html(app(host, { scenarios: [sc] }), { tab: 'review' });
    ok(/data-testid="f84-review"/.test(rv) && /data-testid="f84-rv-edits"/.test(rv) && /data-testid="f84-rv-impact"/.test(rv) && /data-testid="f84-rv-guards"/.test(rv) && /data-testid="f84-rv-chart"/.test(rv) && /data-testid="f84-rv-accept"/.test(rv), 'S03: edits, chart, impact, guards and Accept');
    ok(/data-testid="f84-rv-none"/.test(html(app(host), { tab: 'review' })), 'S03: nothing to review says so'); }
  ok(/data-testid="f84"/.test(none) && /data-help="F84"/.test(none) && /data-testid="f84-noref"/.test(none), 'no reference plan: the window says what to do');
  ok(/data-testid="f84-kpi-effort"/.test(none) && /data-testid="f84-kpi-cost"/.test(none), 'GNT-012: Effort and Cost cards sit above every tab');
  const h = html(app(host, { _undo: { project: before } }), { only: true });
  const cell = (id) => ((h.match(new RegExp('data-testid="f84-chg-' + id + '"[^>]*>(.*?)</td>')) || [])[1] || '').replace(/<[^>]+>/g, '');
  eq(cell(succ.id), '↑ +18.0 / ↑ +18.0', 'GNT-004 / GNT-021: the Change cell of an affected row, arrows and one decimal');
  eq(((html(app(host, { _undo: { project: before } })).match(new RegExp('data-testid="f84-chg-' + pred.id + '"[^>]*>(.*?)</td>')) || [])[1] || '').replace(/<[^>]+>/g, ''), '0.0 / 0.0', 'an unaffected row shows 0.0');
  ok(count(h, /data-testid="f84-fragtag"/g) === 1 && count(h, /data-testid="f84-tie"/g) === 2 && /#7A4FD0/.test(h), 'GNT-020: fragnet tag and fill on the new activity, two tie-in links listed');
  ok(count(h, /data-testid="f84-ghost"/g) > 0 && count(h, /data-testid="f84-ghost"/g) === count(h, /data-testid="f84-dot"/g) - 1, 'every changed host row has a ghost bar and a green dot');
  ok(new RegExp('<tr[^>]*aria-selected="true"[^>]*data-testid="f84-row-' + succ.id + '"').test(h), 'GNT-018: the activity selected elsewhere is the selected row here');
  ok(/data-testid="f84-finish"/.test(h) && h.includes(' +' + (E.solveCPM(host).makespan - bres.makespan) + ' d</span>'), 'GNT-022: the finish chip shows the shift of the project finish');
  ok(/<b>D\d+ → D\d+<\/b>/.test(h), 'GNT-005: old → new dates in bold');
  ok(/role="grid"/.test(h) && /tabindex="0"/.test(h) && /aria-rowcount="/.test(h), 'GNT-019 / NFR-014: the grid takes keyboard focus');
  const c = html(app(host, { _undo: { project: before } }), { tab: 'crit' });
  ok(/data-testid="f84-crit-FR1"/.test(c) && /\+ (<!-- -->)?added/.test(c) && />both</.test(c.replace(/<!-- -->/g, '')), 'GNT-016: the comparison lists added and both');
  const f = html(app(host), { tab: 'find', q: 'delay' });
  ok(/data-testid="f84-hit-activity-FR1"/.test(f) && /data-testid="f84-hit-wbs-Delay event"/.test(f), 'GNT-014: one search finds the activity and its WBS');
  ok(/data-testid="f84-groups"/.test(html(app(host), { tab: 'find' })) && V.LEFT_VIEWS.every(k => new RegExp('<option value="' + k + '"').test(f)), 'GNT-015: the six left views are offered');
  const big = { ...cl(p0), horizon: 6000, activities: Array.from({ length: 5000 }, (_, i) => ({ id: 'B' + i, name: 'n' + i, dur: 1, preds: i ? [{ id: 'B' + (i - 1), type: 'FS', lag: 0 }] : [], req: {}, cal: 'all7' })) };
  const bigH = html(app(big, { _undo: { project: big } }));
  ok(count(bigH, /data-testid="f84-row-/g) <= 40 && count(bigH, /data-testid="f84-row-/g) > 0 && /aria-rowcount="5000"/.test(bigH), 'GNT-017: 5,000 rows, only the rows in view are in the DOM');
}

// ------------------------------------------------------------------------------------------------ Health checks (PRD section 20)
{
  const H = await import('../src/workspace/logic/healthView.js');
  const { runHealth, dcmaHealthScore } = await import('../src/agent/dcma.js');
  const { presetScheme, DEFAULT_SCHEME, PRESETS, DCMA_MAP } = await import('../src/analysis/quality/metrics.js');
  const { scheduleOf } = await import('../src/analysis/quality/schedule.ts');
  const { runDcma14, drillRows } = await import('../src/analysis/quality/dcma14.ts');
  const { addTenantCheck, emptyTenantLib } = await import('../src/analysis/quality/customChecks.ts');
  const RF = await import('../src/workspace/logic/reportFormats.js');
  const { unzipSync, strFromU8 } = await import('fflate');
  const cal = E.makeCalendar('wd5', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 800);
  const mk = (rows, extra = {}) => ({ key: 'custom', name: 'Checks', calendars: { wd5: cal }, defaultCal: 'wd5', resources: [], horizon: 800, dataDate: 0,
    activities: rows.map(([id, dur, preds, x]) => ({ id, name: 'Act ' + id, dur, preds: preds.map(([pid, type = 'FS', lag = 0]) => ({ id: pid, type, lag })), req: {}, cal: 'wd5', ...(x || {}) })), ...extra });
  // one defect of every kind: A/B out of sequence, C lead, D lag, K hard constraint (and negative float), X open start, Y open finish, G dangling both ways, L long path (high float elsewhere)
  const bad = mk([
    ['S', 0, [], { status: 'Complete', actStart: 0, actFinish: 0 }], ['A', 5, [['S']], { status: 'Active', actStart: 0 }], ['B', 4, [['A']], { status: 'Active', actStart: 1 }], ['C', 3, [['B', 'FS', -2]]], ['D', 3, [['C', 'FS', 2]]],
    ['K', 3, [['D']], { cstr: { type: 'FNLT', day: 4 } }], ['X', 2, []], ['Y', 2, [['S']]], ['G', 3, [['D', 'FF']]], ['L', 100, [['S']]], ['Z', 0, [['K'], ['X'], ['L'], ['G', 'SS']]],
  ], { dataDate: 3 });
  const cb = E.solveCPM(bad);

  console.log('HCK-001 DCMA 14-point: thresholds, pass / fail, counts, drill-down');
  const s14 = scheduleOf(bad, cb), d14 = runDcma14(s14);
  eq(d14.rows.map(r => r.no), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], 'fourteen checks, numbered 1 to 14');
  eq(Object.keys(DCMA_MAP).length, 14, 'each of the 14 maps to a metric of the library, so the DCMA preset scores them as the active set');
  ok(d14.rows.every(r => r.thr && ['pass', 'warn', 'fail', 'n/c', 'info'].includes(r.result)), 'every check has a threshold and a result');
  eq(Object.values(d14.counts).reduce((a, b) => a + b, 0), 14, 'the counts add up to the 14 checks');
  const leads14 = d14.rows.find(r => r.key === 'leads'), hard14 = d14.rows.find(r => r.key === 'hard');
  eq([leads14.result, leads14.num, drillRows(s14, leads14).map(r => r.id)], ['fail', 1, ['C']], 'the lead fails its check and the drill-down names activity C');
  eq([hard14.num, drillRows(s14, hard14).map(r => r.id)], [1, ['K']], 'hard constraints: count 1, drill-down to K');
  ok(d14.rows.filter(r => r.ids.length).every(r => r.links || drillRows(s14, r).length === r.ids.length), 'the drill-down lists one row per counted activity');

  console.log('HCK-002 additional checks');
  const x = Object.fromEntries(H.extraChecks(bad, cb).map(r => [r.key, r]));
  eq(Object.keys(x), ['open_start', 'open_finish', 'leads', 'lags', 'hard', 'high_float', 'neg_float', 'missing_logic', 'oos', 'dangling', 'loops'], 'the eleven named checks');
  eq([x.open_start.ids, x.open_finish.ids], [['X'], ['Y']], 'open ends: X has no predecessor, Y no successor (project start and finish exempt)');
  eq([x.dangling.ids, x.dangling.result], [['G'], 'warn'], 'open ends, wider definition: G has links but its start is driven by none and its finish drives none');
  eq([x.leads.ids, x.leads.result, x.lags.ids], [['C'], 'fail', ['D']], 'the lead on C fails, the lag on D is counted');
  eq(x.hard.ids, ['K'], 'hard constraint on K');
  ok(x.neg_float.n > 0 && x.neg_float.ids.includes('K') && x.neg_float.result === 'fail', 'negative float behind the finish-no-later-than date fails');
  ok(x.high_float.ids.includes('Y') && !x.high_float.ids.includes('L'), 'high float: Y floats more than 44 wd, the long path does not');
  ok(['X', 'Y'].every(id => x.missing_logic.ids.includes(id)), 'missing logic names both open ends');
  eq(x.oos.ids, ['B'], 'out of sequence: B started before A finished');
  eq([x.loops.n, x.loops.result], [0, 'pass'], 'no loop in this network');
  const loop = mk([['A', 2, []], ['B', 3, [['A'], ['D']]], ['C', 2, [['B']]], ['D', 2, [['C']]], ['E', 0, [['D']]]]);
  const xl = H.extraChecks(loop, null).find(r => r.key === 'loops');
  eq([xl.n, xl.result, xl.ids.slice().sort()], [1, 'fail', ['B', 'C', 'D']], 'a loop fails and names its activities');
  ok(H.extraChecks(cl(p0), E.solveCPM(cl(p0))).every(r => Number.isInteger(r.n) && Array.isArray(r.ids)), 'the checks run on the construction project');

  console.log('HCK-005 findings by severity, linked to rows; scoring follows the active metric set');
  const pc = cl(p0), cc = E.solveCPM(pc), fd = runHealth(pc, cc, H.activeScheme(pc));
  eq(fd.map(f => f.code), DEFAULT_SCHEME.metrics.map(m => m.code), 'no set saved on the version: the default set (Validation tab) is the one scored');
  const dc = { ...pc, assurance: { scheme: presetScheme('DCMA') } }, fdc = runHealth(dc, cc, H.activeScheme(dc));
  eq(fdc.map(f => f.code), PRESETS.DCMA.metrics.map(m => m.code), 'a set saved on the version replaces it: the same screen now scores the DCMA set');
  const gb = H.severityGroups(runHealth(bad, cb, H.activeScheme(bad)));
  eq(gb.map(g => g.sev), ['fail', 'warn', 'pass', 'none'].filter(sv => gb.some(g => g.sev === sv)), 'groups come worst first: fail, warning, pass, not scored');
  ok(gb[0].sev === 'fail' && gb[0].findings.every(f => f.status === 'fail') && gb[0].ids.includes('C'), 'the fail group holds only failing checks and names their activities');
  ok(gb.every(g => g.findings.every((f, i, a) => !i || (a[i - 1].weight || 0) >= (f.weight || 0))), 'inside a group the heaviest check comes first');
  eq(gb.reduce((t, g) => t + g.findings.length, 0), DEFAULT_SCHEME.metrics.length, 'every check of the set is in exactly one group');
  ok(gb.flatMap(g => g.ids).every(id => bad.activities.some(a => a.id === id)), 'every id of a finding is a row of the schedule');

  console.log('HCK-003 own checks join the active set');
  const own = { code: 'XA1', name: 'Long non-critical work', std: 'contract', scope: 'acts', filter: 'incomplete AND normal AND dur > 30', denominator: 'incomplete AND normal', direction: 'lower', bands: { pass: 0.05, warn: 0.2 }, unit: 'pct' };
  const lib = addTenantCheck(emptyTenantLib(), 'orgA', own).lib;
  const fa = runHealth(bad, cb, H.activeScheme(bad, lib, 'orgA')), fb = runHealth(bad, cb, H.activeScheme(bad, lib, 'orgB'));
  ok(fa.some(f => f.code === 'XA1' && f.ids.includes('L')) && !fb.some(f => f.code === 'XA1'), 'organisation A scores its own check (it names L), organisation B does not see it');

  console.log('HCK-004 progress against the baseline, change between versions');
  const prog = mk([['S', 0, [], { status: 'Complete', actStart: 0, actFinish: 0, blStart: 0, blFinish: 0 }], ['A', 5, [['S']], { status: 'Complete', actStart: 0, actFinish: 5, blStart: 0, blFinish: 5 }],
    ['B', 5, [['A']], { status: 'Active', actStart: 7, blStart: 5, blFinish: 10 }], ['C', 5, [['B']], { blStart: 10, blFinish: 15 }], ['Z', 0, [['C']], { blStart: 15, blFinish: 15 }]], { dataDate: 12 });
  const pr = Object.fromEntries(H.progressChecks(prog, E.solveCPM(prog)).map(r => [r.code, r]));
  eq(Object.keys(pr), H.PROGRESS, 'missed tasks, BEI, invalid dates, out of sequence, baseline coverage, finish variance, slipped finishes');
  eq([pr.PR1.ids, pr.PR1.result], [['B'], 'fail'], 'B was due by the data date in the baseline and is not finished: a missed task');
  ok(pr.PR2.result === 'fail' && /2 \/ 3/.test(pr.PR2.text), 'BEI: 2 of the 3 due activities are finished');
  ok(pr.BL1.result === 'pass' && pr.BL3.ids.includes('C'), 'every activity has a baseline; C now finishes after its baseline finish');
  ok(H.progressChecks(bad, cb).filter(r => /^(PR1|PR2|BL)/.test(r.code)).every(r => r.result === 'n/c' && /baseline/.test(r.text)), 'no baseline: the baseline checks say so instead of passing');
  const v1 = { label: 'Update 1', project: cl(p0), startDate: '2024-07-15' }, edited = cl(p0);
  const tgt = edited.activities.find(a => a.dur > 3 && (a.preds || []).length);
  tgt.dur += 4; tgt.preds = tgt.preds.slice(1);
  edited.activities.push({ id: 'NEW1', name: 'Added scope', dur: 5, preds: [{ id: tgt.id, type: 'FS', lag: 0 }], req: {}, cal: tgt.cal, wbs: tgt.wbs });
  const ch = H.changeChecks(v1, { label: 'Update 2', project: edited, startDate: '2024-07-15' }), cr = Object.fromEntries(ch.rows.map(r => [r.key, r]));
  ok(cr.added.n === 1 && cr.added.ids.includes('NEW1') && cr.duration.n === 1 && cr.duration.ids.includes(tgt.id) && cr.logic.n >= 1, 'added activity, changed duration and removed link are counted and named');
  ok(ch.total >= 3 && ['warn', 'fail'].includes(ch.result) && ch.durShiftWd === 4, 'a changed version does not pass; the duration shift is 4 wd');
  eq([H.changeChecks(v1, { ...v1, label: 'Update 2' }).total, H.changeChecks(v1, { ...v1, label: 'Update 2' }).result], [0, 'pass'], 'an unchanged version passes');

  console.log('HCK-007 assurance report');
  const fbad = runHealth(bad, cb, H.activeScheme(bad)), rep = H.assuranceReport(fbad, { name: 'Checks', scheme: 'Validation tab', score: dcmaHealthScore(fbad) });
  eq([rep.sections[0].cols, rep.sections[0].rows.length], [['Severity', 'Check', 'Result', 'Activities'], fbad.length], 'one line per check of the active set');
  const docx = RF.build(rep, 'docx'), xml = strFromU8(unzipSync(docx.bytes)['word/document.xml']);
  ok(/\.docx$/.test(docx.name) && xml.includes('Assurance report') && xml.includes('Metric set: Validation tab') && xml.includes(fbad.find(f => f.status === 'fail').title.replace(/&/g, '&amp;')), 'Word file: title, metric set and the failing checks');
  ok(RF.build(rep, 'pdf').html.includes('Assurance report'), 'PDF: the print-ready page');

  console.log('F85 window (server-rendered against the real engine)');
  const render = await ssr('F85');
  // baseline / healthOpts: what the app's cpmForView falls back to and the day-grid profile (F85 reads the Validation tab's CPM, AUD2-C9)
  const app = (project, extra = {}) => ({ project, E, baseline: E.solveCPM(project), healthOpts: () => ({}), state: { role: 'planner', startDate: '2024-07-15', projRows: [] }, scenarios: [], setState() {}, ...extra });
  const html = (a, props) => render(makeApi(a), props);
  const count = (str, re) => (str.match(re) || []).length;
  const hf = html(app(bad));
  ok(/data-testid="f85-sev-fail"/.test(hf) && hf.indexOf('f85-sev-fail') < hf.indexOf('f85-sev-pass'), 'Findings tab: the fail group is drawn before the pass group');
  ok(/data-testid="f85-score"/.test(hf) && hf.includes('DCMA 14') && /data-testid="f85-id-C"/.test(hf), 'the score names the active set; a finding lists its activities as buttons');
  const hx = html(app(bad), { tab: 'extra' });
  eq(count(hx, /data-testid="f85-x-/g), 11, 'Additional checks tab: eleven rows');
  ok(/f85-x-dangling.*?f85-id-G/.test(hx) && hx.includes('Dangling starts or finishes'), 'the dangling row names G');
  ok(/data-testid="f85-unsolved"/.test(html(app(loop), { tab: 'extra' })) && /f85-x-loops.*?f85-id-B/.test(html(app(loop), { tab: 'extra' })), 'a looped network: the window says it does not solve and still names the loop');
  const hp = html(app(prog), { tab: 'prog', items: [{ id: 1, label: 'Update 1', project: cl(p0), startDate: '2024-07-15' }] });
  ok(/f85-p-PR1.*?f85-id-B/.test(hp) && /data-testid="f85-chg-total"/.test(hp) && hp.includes('Update 1'), 'Progress and change tab: missed task B, and the change list against Update 1');
  ok(/data-testid="f85-noref"/.test(html(app(prog), { tab: 'prog' })), 'with no other version it says so');
  const hr = html(app(bad), { tab: 'review' });
  ok(/data-testid="f85-flag-C"/.test(hr) && hr.includes('Real problem') && /data-testid="f85-apply"/.test(hr) && /Apply \d+ fixes/.test(hr), 'Review tab: the lead on C is a real problem with a fix to apply');
  ok(/<button[^>]*data-testid="f85-explain"[^>]*>/.test(hr) && /disabled/.test(hr.match(/<button[^>]*data-testid="f85-explain"[^>]*>/)[0]) && /data-testid="f85-nomodel"/.test(hr), 'Review tab, no model connected: Explain is disabled and the window says why');
  const hm = html(app(bad, { modelChatOf: () => ({ name: 'Test model', chat: async () => ({ text: '[]' }) }) }), { tab: 'review' });
  ok(/data-testid="f85-explain"/.test(hm) && !/data-testid="f85-nomodel"/.test(hm) && hm.includes('Test model'), 'Review tab, model connected: Explain names the model');
  const ho = html(app(bad), { tab: 'own', lib, org: 'orgA' });
  ok(/data-testid="f85-own-XA1"/.test(ho) && /data-testid="f85-add"/.test(ho) && !/f85-own-XA1/.test(html(app(bad), { tab: 'own', lib, org: 'orgB' })), 'Own checks tab: organisation A sees its check, B does not');
  ok(/f85-f-XA1/.test(html(app(bad), { lib, org: 'orgA' })), 'and the check is one of the findings of organisation A');
  const ha = html(app(bad), { tab: 'all', items: [{ id: 1, label: 'Update 1', project: bad }, { id: 2, label: 'Update 2', project: cl(p0) }] });
  ok(/data-testid="f85-run-all"/.test(ha) && ha.includes('Run checks on 2 versions'), 'All versions tab: one button runs the set on every version');
}

// ------------------------------------------------------------------------------------------------ Import / export (PRD section 6)
{
  const X = await import('../src/io/xer.js');
  const sm = readFileSync(join(here, '../public/uploads/j12051_2.sm'), 'utf8');
  const j120 = E.buildFromSMText(sm, 'j12051_2.sm'), parsed = E.parseSM(sm);

  console.log('IMP-002 TASKRSRC quantities, PSPLIB j12051_2');
  const xer = X.projectToXER(j120, E.solveCPM(j120), { start: '2024-07-15' }), px = X.parseXER(xer);
  const codeOf = Object.fromEntries(px.tables.TASK.rows.map(r => [r.task_id, r.task_code])), rsOf = Object.fromEntries(px.tables.RSRC.rows.map(r => [r.rsrc_id, r.rsrc_short_name]));
  const tr = px.tables.TASKRSRC.rows, demands = j120.activities.reduce((t, a) => t + Object.values(a.req || {}).filter(u => u > 0).length, 0);
  eq([tr.length, j120.activities.length, j120.resources.length], [demands, parsed.nJobs, parsed.nRes], 'the file carries every job, every renewable resource and one TASKRSRC row per demand');
  const back = X.xerToProject(xer).project, reqOf = (p) => Object.fromEntries(p.activities.map(a => [a.id, Object.fromEntries(Object.entries(a.req || {}).filter(([, u]) => u > 0).map(([k, u]) => [(p.resources.find(r => r.id === k) || {}).name || k, u]))]));
  eq(reqOf(back), reqOf(j120), 'import reads each assignment back with exactly the units of the .sm demand (all 120 jobs)');
  const hpd = 8, byAct = new Map(j120.activities.map(a => [a.id, a]));
  ok(tr.every(r => { const a = byAct.get(codeOf[r.task_id]), u = Object.entries(a.req).find(([k]) => (j120.resources.find(x => x.id === k) || {}).name === rsOf[r.rsrc_id] || k === rsOf[r.rsrc_id]); return u && +r.target_qty_per_hr === u[1] && +r.target_qty === u[1] * a.dur * hpd; }),
    'each TASKRSRC row: units per hour = the demand, budgeted quantity = units x duration x 8 h');
  eq(back.resources.map(r => r.capacity).sort(), j120.resources.map(r => r.capacity).sort(), 'resource limits survive');

  console.log('IMP-003 round trip: import, export, import');
  for (const [label, src] of [['j12051_2', xer], ['construction', X.projectToXER(cl(p0), E.solveCPM(cl(p0)), { start: '2024-07-15' })]]) {
    const rt = X.roundTrip(src), c1 = E.solveCPM(rt.first.project), c2 = E.solveCPM(rt.second.project);
    ok(rt.ok, label + ': activities, durations, links, lags and WBS identical after import, export, import');
    eq([c2.S, c2.F, c2.makespan], [c1.S, c1.F, c1.makespan], label + ': identical CPM dates');
    eq(reqOf(rt.second.project), reqOf(rt.first.project), label + ': identical resource assignments');
  }
}

// ------------------------------------------------------------------------------------------------ Non-functional (PRD section 30)
{
  const B = await import('../src/analysis/risk/benchmark.ts');
  const timed = (f) => { const t0 = performance.now(), r = f(); return [performance.now() - t0, r]; };

  console.log('NFR-002 reschedule 400 activities under 1 s');
  for (const size of [400, 408]) {
    const P = B.stressProject(cl(p0), size), [ms, r] = timed(() => E.solveCPM(P));
    ok(P.activities.length >= size && r.ok && ms < 1000, size + ' activities: CPM re-solved in ' + ms.toFixed(0) + ' ms');
  }

  console.log('NFR-004 QSRA: 1,000 iterations on 400 activities under 5 s');
  const q = B.timeRun(cl(p0), { n: 400, iterations: 1000, budgetS: 5 });
  ok(q.ok && q.activities >= 400 && q.iterations === 1000 && q.pass, '1,000 iterations on ' + q.activities + ' activities in ' + q.seconds.toFixed(2) + ' s (one thread, no workers)');

  console.log('NFR-001 a typical schedule (10,000 activities) under 3 s');
  const P10 = B.stressProject(cl(p0), 10000), [ms10, r10] = timed(() => E.solveCPM(P10));
  ok(P10.activities.length >= 10000 && r10.ok && ms10 < 3000, '10,000 activities: CPM in ' + ms10.toFixed(0) + ' ms');

  console.log('NFR-014 accessibility of the delta chips and the grid');
  const lum = (hex) => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const tones = Object.fromEntries([...readFileSync(winPath('F84'), 'utf8').match(/TONE: Record<string, string> = \{([^}]*)\}/)[1].matchAll(/(\w+): '(#[0-9A-Fa-f]{6})'/g)].map(m => [m[1], m[2]]));
  eq(Object.keys(tones), ['late', 'early', 'same', 'none'], 'the Change column has one colour per tone');
  ok(Object.values(tones).every(c => contrast(c, '#FFFFFF') >= 4.5), 'WCAG 2.1 AA: every delta colour has a contrast of 4.5 or more on white (' + Object.values(tones).map(c => contrast(c, '#FFFFFF').toFixed(1)).join(', ') + ')');
  eq([V.fmtDelta(3).arrow, V.fmtDelta(-2).arrow, V.fmtDelta(3).text[0]], ['↑', '↓', '+'], 'a delta is never colour alone: sign and arrow say late or early');
  ok(V.fmtDelta(-2).text !== V.fmtDelta(2).text, 'early and late read differently without colour');
  console.log('  measured: CPM 10,000 activities ' + ms10.toFixed(0) + ' ms, QSRA 1,000 x ' + q.activities + ' in ' + q.seconds.toFixed(2) + ' s');
}

console.log('pl2-schedule: ' + n + ' checks passed');
