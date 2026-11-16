// Data tab Apply and agent Accept must not lose imported data (status, actuals, constraints, LOE, baseline, calendars, WBS, ...).
// Runs the real App method groups (state/dataTab.js, state/agentChat.js) on a stub `this`, with a project imported from a
// synthetic XER (every name and date made up). Usage: npm run test:datatab-apply
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { mkXer, DAY5 } from './wp2-fixtures.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// the state modules pull in .jsx (views, i18n): bundle them the way the other suites do
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.dt-apply-'));
const norm = (f) => JSON.stringify(join(here, '../src/', f).split('\\').join('/'));
writeFileSync(join(tmp, 'entry.jsx'), `export { dataTabActions } from ${norm('state/dataTab.js')};\nexport { agentChatActions } from ${norm('state/agentChat.js')};\nexport { spiderActions } from ${norm('state/spider.js')};
export { scheduleApi } from ${norm('agent/scheduleApi.js')};`);
await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const { dataTabActions, agentChatActions, spiderActions, scheduleApi } = await import(pathToFileURL(join(tmp, 'b.mjs')).href);
rmSync(tmp, { recursive: true, force: true });

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const run = (label, fn) => { try { return fn(); } catch (e) { ok(false, label + ' threw ' + e.message.split('\n')[0]); return null; } };

// 5 x 8 h calendar with two holidays (Wed 2025-01-15 and Thu 2025-01-16) and a 7-day calendar
const EXC = (days) => '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => `(0||${d}()(${d >= 2 && d <= 6 ? '(0||0(s|08:00|f|16:00)())' : ''}))`).join('') + '))(0||Exceptions()(' + days.map((d, i) => `(0||${i}(d|${d})())`).join('') + '))))';
const DAY0 = 45667; // 2025-01-15 as an Excel serial
const xer = mkXer({
  calendars: [{ id: 1, name: 'Standard', hpd: 8, data: DAY5 }, { id: 2, name: 'Site with holidays', hpd: 8, data: EXC([DAY0, DAY0 + 1]) }],
  projects: [{ id: 1, name: 'SYN', flag: 'Y', dd: '2025-01-13 08:00', planStart: '2025-01-06 08:00', tasks: [
    { id: 101, code: 'A1010', h: 24, status: 'TK_Complete', as: '2025-01-06 08:00', ae: '2025-01-08 16:00', rh: 0, tgtS: '2025-01-06 08:00', tgtE: '2025-01-08 16:00' },
    { id: 102, code: 'A1020', h: 40, status: 'TK_Active', as: '2025-01-09 08:00', rh: 16, tgtS: '2025-01-09 08:00', tgtE: '2025-01-15 16:00' },
    { id: 103, code: 'A1030', h: 32, cal: 2, cstr: 'CS_MSOA', cstrDate: '2025-01-20 08:00', tgtS: '2025-01-20 08:00', tgtE: '2025-01-23 16:00' },
    { id: 104, code: 'A1040', h: 80, type: 'TT_LOE', cal: 1 },
    { id: 105, code: 'A1050', h: 16, cstr: 'CS_MEO', cstrDate: '2025-02-07 16:00', tgtS: '2025-02-06 08:00', tgtE: '2025-02-07 16:00' },
  ] }],
  links: [[102, 101], [103, 102], [105, 103]],
});
const { project: src } = xerToProject(xer);
src.activities.forEach((a, i) => { a.blStart = 1 + i; a.blFinish = 3 + i; if (i === 2) a.req = { Crew: 2, Crane: 1 }; });
src.resources = [{ id: 'Crew', name: 'Crew', cap: 3, rate: 100, color: '#3E7CB1', p6Id: '7', type: 'RT_Labor' }, { id: 'Crane', name: 'Crane', cap: 1, rate: 500, color: '#2F6B4F', p6Id: '8', type: 'RT_Equip' }];
src.activities[3].req = {}; // LOE carries no crew
src.activities[2].codes = ['X1'];
src.projectNote = 'keep me'; // an unknown project-level field must also survive

const clone = (o) => JSON.parse(JSON.stringify(o));
const strip = (a) => clone(a);
// calendars hold typed arrays: compare their working-day pattern
const calSig = (c) => JSON.stringify({ id: c.id, name: c.name, week: c.week, day0: c.day0, ex: c.exceptions || [], wx: c.workExceptions || [], work: Array.from(c.isWork) });
const calsSig = (cals) => JSON.stringify(Object.keys(cals).sort().map(k => [k, calSig(cals[k])]));
const projSig = (p) => { const { activities, calendars, ...rest } = p; return JSON.stringify(rest); };
// every top-level activity field, one by one
function fieldLoss(before, after) {
  const lost = new Set();
  const B = new Map(before.activities.map(a => [a.id, a]));
  for (const a of after.activities) { const b = B.get(a.id); if (!b) continue; for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) lost.add(k); for (const k of Object.keys(a)) if (a[k] !== undefined && !(k in b)) lost.add('+' + k); }
  return [...lost].sort();
}

// ---- a stub App: the real mixin methods, the engine, and the few members they touch
function makeApp(project) {
  const app = {
    E, project: clone0(project), state: { datasetKey: 'custom', draft: null, draftErrors: [], editRev: 0, anim: {}, dragLab: {}, tour: -1, agent: { msgs: [] } },
    baseline: null, order: [], toasts: [], snaps: 0, _undo: { before: '' },
    setState(s) { this.state = { ...this.state, ...(typeof s === 'function' ? s(this.state) : s) }; },
    snapUndo() { this.snaps++; }, toastUndo(m) { this.toasts.push(m); }, span: (r) => r.makespan, unit: () => 'd',
    stopLoop() {}, parityStale() {}, pushUpdate() {}, curSchedule() { return this.baseline; },
    schedule() { return scheduleApi(this); }, // AGT-001: Accept reaches the engine through the typed schedule API
  };
  for (const [k, f] of Object.entries(dataTabActions)) app[k] = f.bind(app);
  for (const [k, f] of Object.entries(spiderActions)) app[k] = f.bind(app); // the Spider source follows an edit (a project without one is untouched)
  app.baseline = E.solveCPM(app.project);
  return app;
}
// a shallow clone that keeps typed-array calendars as they are (the app never mutates them)
function clone0(p) { return { ...p, activities: p.activities.map(a => ({ ...a, preds: a.preds.map(x => ({ ...x })), req: { ...a.req } })) }; }

console.log('imported project: ' + src.activities.length + ' activities, calendars ' + Object.keys(src.calendars).join(', ') + ', default ' + src.defaultCal);
ok(src.activities.some(a => a.status === 'Complete' && a.actFinish != null) && src.activities.some(a => a.status === 'Active' && a.actStart != null), 'fixture: complete + active activities with actual dates');
ok(src.activities.some(a => a.cstr) && src.activities.some(a => a.kind === 'LOE') && src.activities.some(a => a.blStart != null && a.tgtStart != null), 'fixture: constraints, LOE, baseline and target dates');
ok(Object.values(src.calendars).some(c => c.exceptions && c.exceptions.length) && Object.keys(src.calendars).some(k => k !== 'wd5' && k !== 'all7'), 'fixture: a custom calendar with holidays');

console.log('Data tab Apply with no edits is a no-op');
{
  const app = makeApp(src);
  const before = clone0(app.project), beforeCals = calsSig(app.project.calendars);
  run('Apply', () => { app.ensureDraft(); app.applyDraft(); });
  ok(!(app.state.draftErrors || []).length, 'no draft errors: ' + JSON.stringify(app.state.draftErrors));
  const after = app.project;
  const lost = fieldLoss(before, after);
  ok(lost.length === 0, 'every activity field unchanged' + (lost.length ? ' - CHANGED: ' + lost.join(', ') : ''));
  ok(JSON.stringify(after.activities.map(strip)) === JSON.stringify(before.activities.map(strip)), 'activities deep-equal');
  ok(calsSig(after.calendars) === beforeCals, 'calendars unchanged (ids, names, weeks, holidays)');
  ok(after.defaultCal === before.defaultCal, 'default calendar kept');
  ok(projSig(after) === projSig({ ...before, horizon: after.horizon }) || projSig({ ...after, horizon: 0 }) === projSig({ ...before, horizon: 0 }), 'project-level fields (schedOptions, dataDate, name, unknown fields) unchanged');
  ok(JSON.stringify(E.solveCPM(after).S) === JSON.stringify(E.solveCPM(before).S), 'CPM starts identical');
}

console.log('Data tab Apply with one edit changes only that field');
{
  const app = makeApp(src);
  const before = clone0(app.project), beforeCals = calsSig(app.project.calendars);
  app.ensureDraft();
  app.setDraft(d => { d.activities.find(a => a.id === 'A1020').name = 'B renamed'; });
  run('Apply', () => app.applyDraft());
  const after = app.project;
  const lost = fieldLoss(before, after);
  ok(lost.join() === 'name', 'only "name" changed (got: ' + lost.join() + ')');
  ok(after.activities.find(a => a.id === 'A1020').name === 'B renamed', 'the edit is applied');
  ok(calsSig(after.calendars) === beforeCals, 'calendars unchanged after an edit');
  // a duration edit on another activity
  const app2 = makeApp(src);
  app2.ensureDraft(); app2.setDraft(d => { d.activities.find(a => a.id === 'A1050').dur = 4; });
  run('Apply', () => app2.applyDraft());
  ok(fieldLoss(before, app2.project).join() === 'dur', 'duration edit changes only "dur" (got: ' + fieldLoss(before, app2.project).join() + ')');
  ok(calsSig(app2.project.calendars) === beforeCals, 'calendars unchanged after a duration edit');
}

console.log('Data tab Apply: a calendar change picks one of the project calendars');
{
  const app = makeApp(src);
  app.ensureDraft(); app.setDraft(d => { d.activities.find(a => a.id === 'A1050').cal = 'all7'; });
  run('Apply', () => app.applyDraft());
  const e = app.project.activities.find(a => a.id === 'A1050');
  ok(!(app.state.draftErrors || []).length && e.cal === 'all7' && app.project.calendars.all7 && app.project.calendars.C2, 'switching to 24/7 adds all7 and keeps the imported calendars');
  const others = fieldLoss(src, app.project);
  ok(others.join() === 'cal', 'only "cal" changed (got: ' + others.join() + ')');
}

console.log('Agent Accept (agentDecide) keeps the same fields');
{
  const Agent = await import('../src/agent/agent.js');
  const app = makeApp(src);
  for (const [k, f] of Object.entries(agentChatActions)) if (!app[k]) app[k] = f.bind(app);
  Object.assign(app, {
    agentProjectTag: () => ({ project: 'x' }), snapshotChangeBaseline: () => null, cloneProject: (p) => p, saveScenarios() {}, agentPush() {}, sessions: null,
    scenarios: [], fmtDate: String, attachProposalImpact: (x) => x,
  });
  const edits = [{ activityId: 'A1050', field: 'duration', before: 2, after: 5 }];
  app.state.agent = { msgs: [{ t: 1, role: 'agent', proposal: { status: 'pending', edits, summary: 's', scenarioName: 'S' } }], sessionId: null };
  const before = clone0(app.project), beforeCals = calsSig(app.project.calendars);
  let err = null; try { app.agentDecide(1, true); } catch (e) { err = e; }
  if (err) ok(false, 'agentDecide runs on the stub: ' + err.message);
  else {
    const lost = fieldLoss(before, app.project);
    ok(lost.join() === 'dur', 'accepting a duration edit changes only "dur" (got: ' + lost.join() + ')');
    ok(calsSig(app.project.calendars) === beforeCals, 'calendars kept');
    ok(app.project.schedOptions && app.project.dataDate === before.dataDate, 'schedOptions and dataDate kept');
  }
}


console.log('A project whose calendars are named wd5 / all7 but carry holidays (Spider / Excel import) keeps them');
{
  const w = src.calendars.C2;
  const sp = { ...clone0(src), defaultCal: 'wd5', calendars: { wd5: E.makeCalendarWithExceptions('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], w.day0, src.horizon, [3, 4], [5]), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], w.day0, src.horizon) } };
  sp.activities.forEach(a => { a.cal = 'wd5'; });
  const beforeCals = calsSig(sp.calendars);
  const app = makeApp(sp);
  app.ensureDraft(); app.setDraft(d => { d.activities.find(a => a.id === 'A1050').dur = 400; }); // a long task: the horizon must grow
  run('Apply', () => app.applyDraft());
  const w5 = app.project.calendars.wd5;
  ok(app.project.horizon > sp.horizon && w5.horizon === app.project.horizon, 'horizon grew with the long task (' + sp.horizon + ' -> ' + app.project.horizon + ')');
  ok(w5.exceptions.join() === '3,4' && w5.workExceptions.join() === '5' && w5.isWork[3] === 0 && w5.isWork[5] === 1, 'wd5 holidays and working exception survive the longer horizon');
  ok(fieldLoss(sp, app.project).join() === 'dur', 'only "dur" changed (got: ' + fieldLoss(sp, app.project).join() + ')');
  const ag = makeApp(sp);
  for (const [k, f] of Object.entries(agentChatActions)) if (!ag[k]) ag[k] = f.bind(ag);
  Object.assign(ag, { agentProjectTag: () => ({ project: 'x' }), snapshotChangeBaseline: () => null, cloneProject: (p) => p, saveScenarios() {}, agentPush() {}, sessions: null, scenarios: [], fmtDate: String, attachProposalImpact: (x) => x });
  ag.state.agent = { msgs: [{ t: 1, role: 'agent', proposal: { status: 'pending', edits: [{ activityId: 'A1050', field: 'duration', before: 2, after: 400 }], summary: 's', scenarioName: 'S' } }], sessionId: null };
  run('Accept', () => ag.agentDecide(1, true));
  const g5 = ag.project.calendars.wd5;
  ok(g5.exceptions && g5.exceptions.join() === '3,4' && g5.workExceptions.join() === '5' && g5.horizon === ag.project.horizon, 'agent Accept keeps the wd5 holidays and grows the calendar with the horizon');
  ok(fieldLoss(sp, ag.project).join() === 'dur', 'agent Accept changes only "dur" (got: ' + fieldLoss(sp, ag.project).join() + ')');
}

console.log('Unchanged predecessor cells are kept as they are, even for ids the cell grammar cannot read');
{
  const odd = clone0(src);
  const old = odd.activities.map(a => a.id);
  odd.activities.forEach((a, i) => { a.id = 'gen-' + old[i].toLowerCase() + '.x'; a.preds = a.preds.map(l => ({ ...l, id: 'gen-' + l.id.toLowerCase() + '.x' })); });
  odd.activities[1].preds[0].aref = 'kept'; // an extra link field
  const app = makeApp(odd);
  app.ensureDraft(); app.setDraft(d => { d.activities[0].name = 'renamed'; });
  run('Apply', () => app.applyDraft());
  ok(!(app.state.draftErrors || []).length, 'no "cannot parse" errors on cells nobody touched: ' + JSON.stringify(app.state.draftErrors));
  ok(JSON.stringify(app.project.activities.map(a => a.preds)) === JSON.stringify(odd.activities.map(a => a.preds)), 'every link kept, extra link fields included');
}

// React 18 batches setState until a microtask: this stub queues the updates the same way (an updater sees the ones before it)
function batched(app) {
  let q = null;
  app.setState = (u) => {
    if (!q) { q = []; queueMicrotask(() => { const list = q; q = null; for (const x of list) app.state = { ...app.state, ...(typeof x === 'function' ? x(app.state) : x) }; }); }
    q.push(u);
  };
  return app;
}
const tick = () => new Promise(r => setTimeout(r, 0));
const durOf = (app, id) => app.project.activities.find(a => a.id === id).dur;

console.log('React 18 batching: an Apply in the same tick as the cell blur keeps the edit');
{
  const app = batched(makeApp(src));
  app.ensureDraft(); // the Data tab render
  app.setDraft(d => { d.activities.find(a => a.id === 'A1050').dur = 9; }); // the cell's onBlur
  run('Apply', () => app.applyDraft()); // the Apply click, before React flushes
  await tick();
  ok(durOf(app, 'A1050') === 9, 'the typed duration is applied (got ' + durOf(app, 'A1050') + ')');
  ok(fieldLoss(src, app.project).join() === 'dur', 'only "dur" changed (got: ' + fieldLoss(src, app.project).join() + ')');
  ok(app.state.draft === null && app.ensureDraft().activities.find(a => a.id === 'A1050').dur === 9, 'after the commit the draft is the new project');
}

console.log('React 18 batching: two cell edits in one tick both reach Apply');
{
  const app = batched(makeApp(src));
  app.setDraft(d => { d.activities.find(a => a.id === 'A1020').name = 'B renamed'; });
  app.setDraft(d => { d.activities.find(a => a.id === 'A1050').dur = 9; });
  await tick();
  run('Apply', () => app.applyDraft());
  ok(fieldLoss(src, app.project).join() === 'dur,name', 'both edits applied (got: ' + fieldLoss(src, app.project).join() + ')');
}

console.log('React 18 batching: Revert then Apply in the same tick applies nothing');
{
  const app = batched(makeApp(src));
  app.setDraft(d => { d.activities.find(a => a.id === 'A1050').dur = 9; });
  await tick();
  run('Revert', () => app.revertDraft());
  run('Apply', () => app.applyDraft());
  await tick();
  ok(durOf(app, 'A1050') === 2, 'the reverted edit is not applied (got ' + durOf(app, 'A1050') + ')');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall datatab-apply checks passed');
process.exit(fails ? 1 : 0);
