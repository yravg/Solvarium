// FEAT-04 (owner decision 2026-10-05): the P6-exact dates of an imported XER are information the planner can show or hide, shown by default.
// Fixture: a synthetic offshore XER (24 h calendars, sub-day durations and lags, one activity in progress, one complete). Checks: the dates are kept
// with their hours, the setting defaults on, off removes every P6 column / field, the delta to the engine is right, EN and ID strings, the XER
// export writes the kept hours, the Gantt table export carries the columns, and the engine schedules exactly as without them.
// Usage: node scripts/test-p6-dates.mjs
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { xerToProject, projectToXER, parseXER } from '../src/io/xer.js';
import { mkXer, DAY24 } from './wp2-fixtures.mjs';
import { p6Of, p6DatesOn, hasP6Dates, fmtP6, p6Delta, p6Day, p6ProjectFinish, p6View } from '../src/analysis/p6dates/p6dates.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import { tr, setLocale, loadTable } from '../src/i18n/index.js';
await loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
import p6d from '../src/i18n/ws/p6d.json' with { type: 'json' };
import '../src/i18n/ws/w3reg.js'; // the command labels are a lazy table: register them like the app does

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const U = (s) => { const [d, t = '00:00'] = s.split(' '); const [y, mo, da] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return Date.UTC(y, mo - 1, da, h, mi); };
const DAY = 86400000;

// ---- fixture: 24 h offshore calendar (hpd 24) and a 12 h day-shift calendar, sub-day durations (30 h, 18 h, 9 h) and a 4 h lag
const DAY12 = '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => `(0||${d}()((0||0(s|06:00|f|18:00)())))`).join('') + '))(0||Exceptions()())))';
const xer = mkXer({
  calendars: [{ id: 1, name: 'Offshore 24h', hpd: 24, data: DAY24 }, { id: 2, name: 'Day shift 12h', hpd: 12, data: DAY12 }],
  projects: [{ id: 1, name: 'OFFSHORE', flag: 'Y', planStart: '2025-01-06 00:00', dd: '2025-01-07 12:00', tasks: [
    { id: 1, code: 'MOB', h: 30, status: 'TK_Complete', as: '2025-01-06 00:00', ae: '2025-01-07 06:00', tgtS: '2025-01-06 00:00', tgtE: '2025-01-07 06:00', es: '', ef: '' },
    { id: 2, code: 'LIFT', h: 18, rh: 12, status: 'TK_Active', as: '2025-01-07 06:00', es: '2025-01-07 12:00', ef: '2025-01-08 00:00', ls: '2025-01-07 12:00', lf: '2025-01-08 00:00', rs: '2025-01-07 12:00', re: '2025-01-08 00:00', tgtS: '2025-01-07 06:00', tgtE: '2025-01-08 00:00', tf: 0 },
    { id: 3, code: 'HOOKUP', h: 9, cal: 2, es: '2025-01-08 06:00', ef: '2025-01-08 15:00', ls: '2025-01-09 09:00', lf: '2025-01-09 18:00', tgtS: '2025-01-08 06:00', tgtE: '2025-01-08 15:00', tf: 12 },
    { id: 4, code: 'DEMOB', h: 24, es: '2025-01-08 04:00', ef: '2025-01-09 04:00', ls: '2025-01-08 04:00', lf: '2025-01-09 04:00', tf: 0 },
    { id: 5, code: 'DONE', h: 0, type: 'TT_FinMile', es: '2025-01-09 04:00', ef: '2025-01-09 04:00', ls: '2025-01-09 18:00', lf: '2025-01-09 18:00' },
  ] }],
  links: [[2, 1, 'FS', 0], [3, 2, 'FS', 0], [4, 2, 'FS', 4], [5, 4, 'FS', 0], [5, 3, 'FS', 0]],
});
if (process.env.P6D_DUMP) writeFileSync(process.env.P6D_DUMP, xer); // the fixture as a file, for a manual import in the browser
const { project, meta } = xerToProject(xer);
const byId = Object.fromEntries(project.activities.map(a => [a.id, a]));

console.log('— 1. the import keeps every P6 date with its hours —');
ok(meta.subDay && meta.subDay.durations >= 3 && meta.subDay.lags === 1, 'fixture has sub-day durations and a sub-day lag (' + JSON.stringify(meta.subDay) + ')');
ok(hasP6Dates(project) && project.p6Exact.v === 1 && project.p6Exact.day0 === meta.day0, 'project.p6Exact is kept on the project (day0 ' + project.p6Exact.day0 + ')');
const L = p6Of(project, 'LIFT'), H = p6Of(project, 'HOOKUP'), M = p6Of(project, 'MOB');
ok(L.ES === U('2025-01-07 12:00') && L.EF === U('2025-01-08 00:00') && L.LS === U('2025-01-07 12:00') && L.LF === U('2025-01-08 00:00'), 'LIFT early and late start / finish to the minute');
ok(L.AS === U('2025-01-07 06:00') && L.AF == null, 'LIFT actual start kept, no actual finish (in progress)');
ok(L.RS === U('2025-01-07 12:00') && L.RF === U('2025-01-08 00:00'), 'LIFT remaining early dates (restart / reend) kept');
ok(L.TS === U('2025-01-07 06:00') && L.TE === U('2025-01-08 00:00'), 'LIFT planned (target) dates kept');
ok(M.AS === U('2025-01-06 00:00') && M.AF === U('2025-01-07 06:00') && M.ES == null, 'MOB (complete): actual dates kept, missing early dates stay null');
ok(H.ES === U('2025-01-08 06:00') && H.EF === U('2025-01-08 15:00') && H.LF === U('2025-01-09 18:00'), 'HOOKUP on the 12 h calendar: 06:00 / 15:00 / 18:00 kept');
ok(!('p6Exact' in (byId.LIFT || {})) && JSON.stringify(project).length - JSON.stringify({ ...project, p6Exact: undefined }).length < 2000, 'kept once per project in a compact form, not per activity');
{
  const plain = JSON.parse(JSON.stringify(project));
  ok(p6Of(plain, 'HOOKUP').EF === H.EF, 'survives a JSON round trip (a saved version keeps them)');
}

console.log('— 2. the setting: on by default, off hides —');
ok(normalizeSettings({}).p6Dates === null && normalizeSettings({ p6Dates: 0 }).p6Dates === false, 'gantt.p6Dates: null default, false when hidden');
ok(p6DatesOn(project, {}) === true && p6DatesOn(project, undefined) === true && p6DatesOn(project, { p6Dates: true }) === true, 'a P6 import shows its dates by default');
ok(p6DatesOn(project, { p6Dates: false }) === false && p6View(project, { p6Dates: false }) === null, 'off: no view at all');
const demo = E.buildConstruction();
ok(!hasP6Dates(demo) && !p6DatesOn(demo, {}) && p6View(demo, {}) === null, 'a project without P6 dates shows nothing (demo)');
ok(!hasP6Dates(xerToProject(xer, { p6Exact: false }).project), 'MS Project XML (p6Exact: false) carries no P6 dates');

console.log('— 3. formatting dd-MMM-yy hh:mm, in the display unit —');
ok(fmtP6(U('2025-01-08 15:00')) === '08-Jan-25 15:00', 'h:mm: 08-Jan-25 15:00 (got ' + fmtP6(U('2025-01-08 15:00')) + ')');
ok(fmtP6(U('2025-01-08 15:00'), 'd') === '08-Jan-25', 'd: the day only');
ok(fmtP6(U('2025-01-08 15:00') + 7000, 'h:mm:ss') === '08-Jan-25 15:00:07', 'h:mm:ss: with seconds');
ok(fmtP6(null) === '—', 'no date: a dash');

console.log('— 4. delta to the engine —');
const cpm = E.solveCPM(project), d0 = Date.UTC(+meta.day0.slice(0, 4), +meta.day0.slice(5, 7) - 1, +meta.day0.slice(8, 10));
const engF = (id) => ({ ms: d0 + (byId[id].dur > 0 ? cpm.F[id] - 1 : cpm.F[id]) * DAY });
for (const id of ['HOOKUP', 'DEMOB']) {
  const exp = Math.round((p6Day(p6Of(project, id).EF, byId[id].dur > 0) - engF(id).ms) / DAY), got = p6Delta(p6Of(project, id).EF, engF(id), { finish: byId[id].dur > 0 });
  ok(got.v === exp && got.differs === (exp !== 0) && got.text === (exp === 0 ? '0' : (exp > 0 ? '+' : '−') + Math.abs(exp) + 'd'), id + ': day-grid finish delta ' + got.text + ' (P6 day minus engine day = ' + exp + ')');
}
ok(p6Day(U('2025-01-08 00:00'), true) === U('2025-01-07 00:00') && p6Day(U('2025-01-08 00:00'), false) === U('2025-01-08 00:00'), 'a finish stamped 00:00 ends the day before (24 h calendar); a start does not');
ok(p6Delta(U('2025-01-08 15:00'), { ms: U('2025-01-08 15:00'), minute: true }).differs === false, 'minute engine, same moment: no highlight');
{
  const d = p6Delta(U('2025-01-08 15:00'), { ms: U('2025-01-08 12:00'), minute: true });
  ok(d.differs && d.text === '+3h' && d.v === 3 * 3600000, 'minute engine 3 h earlier: +3h, highlighted (got ' + d.text + ')');
  const e = p6Delta(U('2025-01-08 15:00'), { ms: U('2025-01-09 15:30'), minute: true });
  ok(e.text === '−1d 00:30', 'minute engine 1 d 30 min later: −1d 00:30 (got ' + e.text + ')');
}
ok(p6ProjectFinish(project) === U('2025-01-09 04:00'), 'project finish in P6 = the latest finish (09-Jan-25 04:00)');

console.log('— 5. EN and ID strings —');
{
  const ke = Object.keys(p6d.en).sort().join(), ki = Object.keys(p6d.id).sort().join();
  ok(ke === ki && Object.keys(p6d.en).length >= 20, 'every P6 dates string exists in EN and ID (' + Object.keys(p6d.en).length + ')');
  ok(Object.keys(p6d.en).every(k => p6d.en[k] && p6d.id[k] && k.split('.').length === 3), 'no empty string, three-segment keys');
  setLocale('en');
  ok(tr('ws.p6d.h_start') === 'P6 Start' && tr('ws.p6d.toggle') === 'P6 dates', 'EN: P6 Start / P6 dates');
  setLocale('id');
  ok(tr('ws.p6d.h_start') === 'Mulai P6' && tr('ws.p6d.h_finish') === 'Selesai P6' && tr('ws.p6d.toggle') === 'Tanggal P6', 'ID: Mulai P6 / Selesai P6 / Tanggal P6');
  ok(tr('ws.cmd.p6_dates') === 'Tampilkan atau sembunyikan tanggal P6', 'ID palette label: Tampilkan atau sembunyikan tanggal P6');
  setLocale('en');
}

console.log('— 6. the engine schedules exactly as before —');
{
  const { p6Exact, ...without } = project;
  const a = E.solveCPM(project), b = E.solveCPM(without);
  ok(JSON.stringify([a.S, a.F, a.makespan, a.TF]) === JSON.stringify([b.S, b.F, b.makespan, b.TF]), 'CPM identical with and without the P6 dates');
  const la = E.levelAIRL ? E.levelAIRL(project) : null, lb = E.levelAIRL ? E.levelAIRL(without) : null;
  ok(!la || JSON.stringify([la.S, la.makespan]) === JSON.stringify([lb.S, lb.makespan]), 'levelling identical' + (la ? '' : ' (no levelAIRL export: skipped)'));
}

console.log('— 7. XER export: the early / late columns keep the hours (no format change) —');
{
  const out = projectToXER(project, cpm, { cpm, start: meta.day0, source: xer, taskIdMap: meta.taskIdMap });
  const px = parseXER(out), row = (c) => px.tables.TASK.rows.find(r => r.task_code === c);
  const fieldsBefore = parseXER(projectToXER({ ...project, p6Exact: undefined }, cpm, { cpm, start: meta.day0, source: xer, taskIdMap: meta.taskIdMap })).tables.TASK.fields.join();
  ok(px.tables.TASK.fields.join() === fieldsBefore, 'TASK has the same columns with or without P6 dates (no new column)');
  // every early / late cell: the P6 stamp (with its hour) where the engine puts the date on the P6 day, the engine's own stamp elsewhere
  const pairs = [['early_start_date', 'ES', false], ['early_end_date', 'EF', true], ['late_start_date', 'LS', false], ['late_end_date', 'LF', true]];
  const plain = parseXER(projectToXER({ ...project, p6Exact: undefined }, cpm, { cpm, start: meta.day0, source: xer, taskIdMap: meta.taskIdMap })).tables.TASK.rows;
  let kept = 0, same = 0, bad = [];
  for (const r of px.tables.TASK.rows) {
    const a = byId[r.task_code], q = p6Of(project, r.task_code), r0 = plain.find(x => x.task_code === r.task_code); if (!a || !q) continue;
    for (const [f, k, fin] of pairs) {
      const d = r0[f] ? new Date(U(r0[f].replace('T', ' '))) : null; if (!d) continue;
      const onDay = q[k] != null && p6Day(q[k], fin && a.dur > 0) === Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      const want = onDay ? new Date(q[k]).toISOString().slice(0, 16).replace('T', ' ') : r0[f];
      if (r[f] !== want) bad.push(r.task_code + '.' + f + ' ' + r[f] + ' want ' + want); else if (onDay) kept++; else same++;
    }
  }
  ok(!bad.length, 'early / late cells: ' + kept + ' carry the P6 hour, ' + same + ' keep the engine stamp (day differs)' + (bad.length ? ': ' + bad.join('; ') : ''));
  ok(kept >= 3, 'at least three early / late cells keep their P6 hour (' + kept + ')');
  const tFields = ['target_start_date', 'target_end_date', 'act_start_date', 'act_end_date'];
  ok(px.tables.TASK.rows.every(r => { const r0 = plain.find(x => x.task_code === r.task_code); return tFields.every(f => r[f] === r0[f]); }), 'planned and actual columns unchanged (the write-back already keeps the source stamps)');
}

// ---- the Gantt (real ganttVals, bundled) and the App actions on a stub app
const here = dirname(fileURLToPath(import.meta.url)), srcp = (f) => join(here, '../src', f).replace(/\\/g, '/');
const tmp = mkdtempSync(join(here, '../node_modules/.sm-p6d-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const entry = join(tmp, 'e.js'), outF = join(tmp, 'e.mjs');
writeFileSync(entry, `export { ganttViewActions } from ${JSON.stringify(srcp('state/ganttView.js'))}; export { p6DatesActions } from ${JSON.stringify(srcp('state/p6Dates.js'))}; export * as C from ${JSON.stringify(srcp('workspace/logic/commands.js'))}; export { setLocale as setLocaleB, loadTable as loadTableB } from ${JSON.stringify(srcp('i18n/index.js'))};`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: outF, jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  loader: { '.png': 'empty', '.svg': 'empty', '.woff2': 'empty', '.md': 'text' }, define: { __SM_VERSION__: '"test"', __SM_COMMIT__: '"test"' }, plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const K = await import(pathToFileURL(outF).href);
const dd = { S: cpm.S, F: cpm.F, makespan: cpm.makespan, usage: cpm.usage, overloads: [], kind: 'cpm', partial: null, res: cpm };
const mkApp = (p, gantt) => {
  const app = { ...K.ganttViewActions, ...K.p6DatesActions, E, project: p, baseline: E.solveCPM(p), leveled: null, changeBaseline: null, toasts: [],
    state: { tab: 'gantt', gantt, selection: null, startDate: meta.day0, an: {} },
    startUTC: () => d0, fmtDate: (d) => new Date(d0 + d * DAY).toISOString().slice(0, 10), calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null, spiderOn: () => false,
    displayData: () => dd, actMap: () => new Map(p.activities.map(a => [a.id, a])),
    gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => cpm, gtToggleIn() {}, gtSet() {},
    toastUndo(t) { this.toasts.push(t); }, setState(f) { const patch = typeof f === 'function' ? f(this.state) : f; Object.assign(this.state, patch); } };
  for (const k of Object.keys(K.p6DatesActions)) app[k] = K.p6DatesActions[k].bind(app);
  return app;
};
const gv = (app) => app.ganttVals({ crash: null, dd, geom: { crit: new Set(cpm.critical) }, overN: 0, p: app.project, playback: null, spanShown: cpm.makespan, st: app.state, unit: 'd', sdv: null }).gtv;

console.log('— 8. Gantt table: P6 Start / P6 Finish / delta, on by default —');
{
  const app = mkApp(project, { links: false }), v = gv(app);
  const keys = v.gtHeadCols.map(c => c.k);
  ok(keys.includes('p6s') && keys.includes('p6f') && keys.includes('p6d'), 'default: the table has P6 Start, P6 Finish and the delta column');
  ok(keys.indexOf('p6s') > keys.indexOf('fd') && keys.indexOf('p6d') === (keys.includes('chg') ? keys.indexOf('chg') : keys.length) - 1, 'placed after the engine dates, before Change (shown with a change baseline only)');
  ok(v.gtHeadCols.filter(c => /^p6/.test(c.k)).every(c => c.hideable), 'the P6 columns are hideable from the header menu');
  ok(v.gtP6Toggle && v.gtP6Toggle.on === true && v.gtP6Toggle.label === 'P6 dates', 'toolbar toggle shows, pressed');
  ok(v.gtP6Cols.length === 3 && v.gtTableW === v.gtHeadCols.reduce((t, c) => t + c.w, 0), 'table width is the sum of its columns (P6 columns counted)');
  const r = v.gtRows.find(x => x.aid === 'HOOKUP');
  ok(r && r.p6Cells[0].text === '08-Jan-25 06:00' && r.p6Cells[1].text === '08-Jan-25 15:00', 'HOOKUP row: P6 Start 08-Jan-25 06:00, P6 Finish 08-Jan-25 15:00');
  const exp = p6Delta(H.EF, engF('HOOKUP'), { finish: true });
  ok(r.p6Cells[2].text === exp.text && !!r.p6Cells[2].differs === exp.differs, 'HOOKUP delta cell ' + r.p6Cells[2].text + (exp.differs ? ' (highlighted)' : ''));
  for (const x of v.gtRows.filter(x => x.p6Cells)) { const pr = app.p6DatesRow(x.aid); if (!pr) continue;
    const want = pr.df.differs || !pr.ds.differs ? pr.df.text : 'start ' + pr.ds.text;
    ok(x.p6Cells[2].text === want && !!x.p6Cells[2].differs === pr.differs, x.aid + ': delta cell ' + x.p6Cells[2].text + (pr.differs ? ' (highlighted)' : '') + ' = finish delta, else the start delta'); }
  const rl = v.gtRows.find(x => x.aid === 'LIFT');
  ok(rl.p6Cells[0].text === '07-Jan-25 06:00', 'LIFT (in progress): P6 Start is the actual start');
  const ch = v.gtSpChooser; ok(!ch || ch.items.some(i => i.key === 'p6' && i.on), 'column chooser lists P6 dates, ticked');
  const m = v.gtBuildModel();
  ok(m.cols.some(c => c.label === 'P6 Start') && m.rows.find(x => x.cells[0] === 'HOOKUP').cells.includes('08-Jan-25 15:00'), 'Gantt table export (CSV / XLSX) carries the P6 columns that are on screen');
  ok(m.rows.every(x => x.cells.length === m.cols.length), 'every exported row has one cell per column');
  { const ac = mkApp(project, { links: false }); ac.changeBaseline = { byId: {} }; const vc = gv(ac), mc = vc.gtBuildModel(), kc = vc.gtHeadCols.map(c => c.k);
    ok(kc.indexOf('p6d') === kc.indexOf('chg') - 1 && mc.rows.every(x => x.cells.length === mc.cols.length), 'with a change baseline: Change follows the P6 columns, one cell per column'); }
  // display unit
  const app2 = mkApp(project, { links: false }); app2.state.an = { parity: { display: 'd' } };
  const r2 = gv(app2).gtRows.find(x => x.aid === 'HOOKUP');
  ok(r2.p6Cells[1].text === '08-Jan-25', 'display unit Days: the P6 dates drop the hours');
  app2.state.an = { parity: { display: 'h:mm:ss' } };
  ok(gv(app2).gtRows.find(x => x.aid === 'HOOKUP').p6Cells[1].text === '08-Jan-25 15:00:00', 'display unit hh:mm:ss: seconds');
}

console.log('— 9. off: everything disappears cleanly —');
{
  const app = mkApp(project, { links: false });
  app.p6DatesToggle();
  ok(app.state.gantt.p6Dates === false && app.toasts.includes('P6 dates hidden'), 'toggle hides them and says so');
  const v = gv(app);
  ok(!v.gtHeadCols.some(c => /^p6/.test(c.k)) && v.gtP6Cols === null && v.gtRows.every(r => !r.p6Cells), 'no P6 column, no P6 cell');
  ok(v.gtP6Toggle && v.gtP6Toggle.on === false, 'the toggle stays to bring them back');
  ok(!v.gtBuildModel().cols.some(c => /P6/.test(c.label)), 'the table export has no P6 column');
  ok(app.p6DatesRow('HOOKUP') === null, 'the inspector gets no P6 row');
  const kp = [{ key: 'finish' }]; app.p6KpiPatch(kp, d0, false); ok(!kp[0].p6, 'KPI Finish has no P6 line');
  const vOn = gv(mkApp(project, { links: false })), p6w = vOn.gtP6Cols.reduce((t, c) => t + c.w, 0);
  ok(gv(app).gtTableW === vOn.gtTableW - p6w, 'the table shrinks by exactly the P6 columns (' + p6w + ' px)');
  app.p6DatesToggle(); ok(app.state.gantt.p6Dates === true && gv(app).gtHeadCols.some(c => c.k === 'p6s'), 'toggle again: back');
  const demoApp = mkApp(demo, { links: false }), dv = gv(demoApp);
  ok(!dv.gtHeadCols.some(c => /^p6/.test(c.k)) && dv.gtP6Toggle === null, 'a project without P6 dates: no column, no toggle');
}

console.log('— 10. inspector and KPI Finish —');
{
  const app = mkApp(project, { links: false });
  const r = app.p6DatesRow('HOOKUP');
  ok(r && r.start === '08-Jan-25 06:00' && r.finish === '08-Jan-25 15:00' && r.early === '08-Jan-25 06:00 → 08-Jan-25 15:00' && r.late === '09-Jan-25 09:00 → 09-Jan-25 18:00', 'inspector: start, finish, early and late pairs');
  ok(r.planned === '08-Jan-25 06:00 → 08-Jan-25 15:00' && r.actual === null, 'inspector: planned pair, no actual pair');
  const kp = [{ key: 'finish', value: 'x' }], eng = d0 + E.finishDayOf(cpm.makespan) * DAY;
  app.p6KpiPatch(kp, eng, false);
  const exp = p6Delta(U('2025-01-09 04:00'), { ms: eng }, { finish: true });
  ok(kp[0].p6 && kp[0].p6.text.startsWith('P6 09-Jan-25 04:00 · ') && kp[0].p6.short.startsWith('P6 09-Jan-25 04:00') && kp[0].p6.differs === exp.differs, 'KPI Finish: ' + kp[0].p6.text + ' / chip ' + kp[0].p6.short);
  await K.loadTableB('id'); // the Indonesian table loads on demand (bundle plan step 2)
  K.setLocaleB('id');
  const ri = app.p6DatesRow('FAKE') || app.p6DatesRow('DEMOB'), mon = ri.finish.slice(3, 6);
  ok(/^09-\S{3}-25 04:00$/.test(ri.finish) && mon.toLowerCase() === 'jan', 'ID: month name from the locale (' + ri.finish + ')');
  const ki = [{ key: 'finish' }]; app.p6KpiPatch(ki, eng, false);
  ok(ki[0].p6 && (ki[0].p6.text.includes('vs mesin') || ki[0].p6.text.includes('sama dengan mesin')), 'ID KPI line: ' + ki[0].p6.text);
  const vi = gv(mkApp(project, { links: false }));
  ok(vi.gtHeadCols.some(c => c.label === 'Mulai P6') && vi.gtHeadCols.some(c => c.label === 'Selesai P6') && vi.gtP6Toggle.label === 'Tanggal P6', 'ID Gantt headers: Mulai P6 / Selesai P6, toggle Tanggal P6');
  K.setLocaleB('en');
}

console.log('— 11. Ctrl+K palette command —');
{
  const app = mkApp(project, { links: false }), cmds = K.C.buildCommands({ app, features: [], views: [], role: 'planner' });
  const c = cmds.find(x => x.id === 'p6-dates');
  ok(c && c.group === 'view' && c.enabled(app) === null, 'p6-dates command in the View group, enabled on a P6 import');
  c.run(app); ok(app.state.gantt.p6Dates === false, 'running it hides the P6 dates');
  c.run(app); ok(app.state.gantt.p6Dates === true, 'running it again shows them');
  ok(typeof c.enabled(mkApp(demo, {})) === 'string', 'disabled with a reason when the project has no P6 dates');
  const hits = K.C.searchPalette(cmds, 'p6 dates').map(x => (x.cmd || x).id);
  ok(hits.includes('p6-dates'), 'palette search "p6 dates" finds it');
  const hitsId = K.C.searchPalette(cmds, 'tanggal p6').map(x => (x.cmd || x).id);
  ok(hitsId.includes('p6-dates'), 'palette search "tanggal p6" (ID) finds it');
}

console.log('— 12. the screens render it —');
{
  const read = (f) => readFileSync(join(here, '../src', f), 'utf8');
  ok(read('views/GanttTab.jsx').includes('data-testid="gantt-p6-toggle"') && read('views/GanttTab.jsx').includes("'gt-cell-' + c.key"), 'GanttTab: toolbar toggle and P6 cells');
  ok(read('workspace/shell/InspectorBody.jsx').includes('insp-p6-start') && read('workspace/shell/InspectorBody.jsx').includes('insp-p6-finish'), 'Inspector: P6 start / finish');
  ok(read('views/KpiStrip.jsx').includes("'-p6'") && read('workspace/shell/Ribbon.jsx').includes("'-p6'"), 'KPI strip and the header KPI chips: the P6 finish line');
  ok(read('App.jsx').includes('p6DatesActions') && read('App.jsx').includes('p6KpiPatch'), 'App mixes the actions in and patches KPI Finish');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
