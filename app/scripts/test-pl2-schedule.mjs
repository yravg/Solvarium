// PlanLab wave 2, schedule cluster (pl2-schedule): proofs for the Schedule view rows GNT-004, 005, 008, 012, 014..017, 019..022. Pure logic, node.
// Usage: node scripts/test-pl2-schedule.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as V from '../src/workspace/logic/scheduleView.js';
import { dataDateLine } from '../src/analysis/gantt/timescale.js';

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

console.log('F84 window (server-rendered against the real engine)');
{
  const { build } = await import('esbuild');
  const { readFileSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const { makeApi } = await import('../src/workspace/api.js');
  const strings = (await import('../src/i18n/ws/pl2s.js')).default;
  await import('../src/i18n/ws/register.js');
  const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl2s-'));
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
  const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
  const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /\.jsx?$/ }, a => { const t = readFileSync(a.path, 'utf8'); return t.includes('import.meta.glob(') ? { contents: t.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null; }); } };
  const win = join(here, '../src/workspace/windows/F84Window.jsx'), entry = join(tmp, 'entry.jsx'), out = join(tmp, 'out.mjs');
  writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${JSON.stringify(win.replace(/\\/g, '/'))};
export default (api, props) => renderToStaticMarkup(React.createElement(W, { api, props }));`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', plugins: [css, glob], external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
  const render = (await import(pathToFileURL(out).href)).default;
  const used = [...new Set([...readFileSync(win, 'utf8').matchAll(/ws\.pl2s\.[a-z_0-9]+/g)].map(m => m[0]))].filter(k => !k.endsWith('_'));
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

console.log('pl2-schedule: ' + n + ' checks passed');
