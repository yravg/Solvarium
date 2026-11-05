// Previous version method (RCS-009 / RCS-001) and Advanced on the day grid: F18 keeps the activity order of a chosen version of the SAME project (the version store),
// on the Spider profile (start dates of that version levelled with its own saved choice) and on the day grid (the AIRL placement order of that version, F18b
// engineOptions). Hand calculations:
//  Spider (R1 capacity 1, Mon-Fri 8 h, Mon 2024-01-01; A B C 8 h, no links): version 1 levels A Mon, B Tue, C Wed. The open version has C 16 h.
//   Without the option: A Mon, B Tue, C Wed-Thu. With version 1: A key Mon, B key Tue, C (changed duration) falls back to its own early start Mon:
//   A Mon 1, C Tue 2 - Wed 3, B Thu 4 (the same hand calculation as test-spider-app.mjs).
//  Day grid (R capacity 1, 7-day week, no links, three activities): version 1 durations A 3, B 2, C 1 -> late starts A 0, B 1, C 2 -> LST order A B C -> starts A 0, B 3, C 5.
//   The open version has A 1, B 2, C 3 -> LST order C B A -> starts C 0, B 3, A 5. With version 1's order A B C: A 0, B 1, C 3.
//   A new activity D (1 d) in the open version is placed by its early start (as F18b does), the others keep version 1's order.
// ASSUMED (no Spider specification of the order a version stores): a stored version keeps no placement order, so it is recomputed from the version on load: the
// Spider profile levels it with the choice saved with that version (F18 / calc record), the day grid with the rule order of the open session; "storage" is the
// version store of the project (the only storage Solvarium has); a missing version aborts the run (Spider: "aborts if file missing", rule prevVersionMissing).
// Advanced on the day grid: Spider's operator is unpublished (Q11); the documented probes RSC04 / RSC25 give Standard's order, so the AIRL pass runs.
//
// Usage: node scripts/test-prev-version.mjs
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { build, act, iso } from './spider-synth.mjs';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.js';
import { loadKit } from './agent-harness.mjs';
import { createStore } from '../src/projects/store.js';
import { saveSpiderCalc } from '../src/projects/spiderCalc.js';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { otherVersions, readPrevFile } from '../src/workspace/logic/prevVersion.js';
import { normalizeRcsOptions, rcsMethod, rcsScriptLine, RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { runSpiderLevel, previousVersionOf } from '../src/analysis/parity/spiderLevel.js';

const kit = await loadKit();
const headless = (project, o) => {
  const app = kit.makeApp(project, o);
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  app.snapUndo = function (label) { this._undo = { label, project: this.project, baseline: this.baseline, leveled: this.leveled, before: this.span(this.curSchedule()) }; };
  return { app, api: makeApi(app) };
};
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// a store with the project, its versions, and an app that has it open (the last version): { h, store, cuts }
async function openWith(projects, extra = {}) {
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const row0 = await store.createProject({ project: projects[0], code: 'PV', name: 'Prev' });
  for (const p of projects.slice(1)) await store.saveVersion(row0.cutoffs[0].id, { project: p });
  const row = (await store.projects()).find(r => r.id === row0.id), cuts = [...row.cutoffs].sort((a, b) => a.ver - b.ver);
  const h = headless(projects[projects.length - 1], { custom: true });
  Object.assign(h.app, { projApi: store, projActive: () => ({ project: row, cutoff: cuts[cuts.length - 1] }), ...extra });
  return { h, store, cuts };
}
const run = (h, rcs) => new Promise(res => { startLevel(h.api, rcs, { onDone: res }, { defer: (f) => f() }); });

// ---------------------------------------------------------------- the record and the documented script line
await t('record: previousVersion is a version id or null; the script line is Spider\'s PREVVER + PROJSETPRECPROJ', () => {
  eq([normalizeRcsOptions(null).previousVersion, normalizeRcsOptions({ previousVersion: 7 }).previousVersion, normalizeRcsOptions({ previousVersion: '7' }).previousVersion, normalizeRcsOptions({ previousVersion: -1 }).previousVersion], [null, 7, null, null], 'a positive whole number, else the plan on screen');
  ok(/TYPE:PREVVER,/.test(rcsScriptLine({ method: 'previous' })), 'TYPE: PREVVER as in the Spider scripting reference');
  ok(/PROJSETPRECPROJ\(PV, 1, project\)/.test(rcsScriptLine({ method: 'previous' }, { code: 'PV', ver: 1, storage: 'project' })), 'PROJSETPRECPROJ(code, ver, storage) with the chosen version');
  ok(!/PROJSETPRECPROJ/.test(rcsScriptLine({ method: 'standard' }, { code: 'PV', ver: 1, storage: 'project' })), 'only the Previous version method names one');
});
await t('methods: Previous version and Advanced run on the day grid', () => {
  eq([rcsMethod('previous', 'day').run, rcsMethod('previous', 'day', { previous: true })], [null, { run: 'airl', note: 'previous-order' }], 'day grid: needs a version or a plan on screen, then the AIRL pass in its order');
  eq(rcsMethod('previous', 'spider', { previous: true }), { run: 'spider-advance', note: 'previous-run' }, 'Spider unchanged');
  eq(rcsMethod('advanced', 'day'), { run: 'airl', note: 'advanced-airl' }, 'Advanced on the day grid = the AIRL pass (documented as Standard\'s order)');
  eq(rcsMethod('advanced', 'spider'), { run: 'spider-advance', note: 'advance' }, 'Spider unchanged');
});

// ---------------------------------------------------------------- Spider profile
const spmk = (cH) => SP.spiderToProject(build({ acts: [act('A', 8), act('B', 8), act('C', cH)], links: [], over: { resources: [{ Code: 'R1', Name: 'R1', Number: '1', Calen: 'CAL' }], assigns: ['A', 'B', 'C'].map(c => ({ OperCode: c, ResCode: 'R1', Number: '1', Load: '100' })) } })).project;
const day = (r, c) => iso(r.rows.get(c).S).slice(5, 10);
await t('Spider: a chosen version of the project gives the order; the open version has a changed activity', async () => {
  const { h, cuts } = await openWith([spmk(8), spmk(16)]);
  eq(otherVersions(h.app).map(c => c.id), [cuts[0].id], 'the other versions of the open project are offered, not the open one');
  const plain = await run(h, { method: 'standard' }), sr = (x) => h.app.spiderRunOf(h.app.leveled);
  eq(['A', 'B', 'C'].map(c => day(sr(), c)).join(' '), '01-01 01-02 01-03', 'without the option: A Mon, B Tue, C Wed');
  const r = await run(h, { method: 'previous', previousVersion: cuts[0].id });
  eq([r.status, r.engineRun], ['ok', 'spider-advance'], 'the run is recorded');
  eq(['A', 'B', 'C'].map(c => day(sr(), c)).join(' '), '01-01 01-02 01-03', 'with version 1 from the store: A Mon, B Tue, C Wed (the changed C falls to its least-float slot)');
  ok(plain.status === 'ok', 'baseline ran');
});
await t('Spider: the version is levelled with the choice saved with it', async () => {
  const { h, store, cuts } = await openWith([spmk(8), spmk(16)]);
  saveSpiderCalc(store, cuts[0].id, { profile: 'spider', level: { on: true, field: 'alapStart', direction: 'desc', variant: 'advance' } });
  const v1 = (await store.loadVersion(cuts[0].id)).project;
  const want = runSpiderLevel(spmk(16), { field: 'alapFinish', direction: 'asc', previous: previousVersionOf(runSpiderLevel(v1, { field: 'alapStart', direction: 'desc', variant: 'advance' })) });
  await run(h, { method: 'previous', previousVersion: cuts[0].id });
  const got = h.app.spiderRunOf(h.app.leveled);
  eq(['A', 'B', 'C'].map(c => got.rows.get(c).S), ['A', 'B', 'C'].map(c => want.rows.get(c).S), 'same starts as the engine given the version\'s own saved choice (cross-check)');
});
await t('Spider: a version that is gone aborts the run and nothing is levelled', async () => {
  const { h } = await openWith([spmk(8), spmk(16)]);
  const r = await run(h, { method: 'previous', previousVersion: 99999 });
  eq([r.status, (r.abortItems || []).map(a => a.rule)], ['aborted', ['prevVersionMissing']], 'aborted with the prevVersionMissing rule');
  ok(!h.app.leveled, 'no plan was made');
});
await t('Spider: no version chosen keeps the plan on screen as before', async () => {
  const { h } = await openWith([spmk(8), spmk(16)]);
  await run(h, { method: 'standard', field: 'start', direction: 'desc' });
  const a = JSON.stringify([...h.app.spiderRunOf(h.app.leveled).rows.values()].map(r => [r.S, r.F]));
  await run(h, { method: 'previous', field: 'start', direction: 'asc' });
  eq(JSON.stringify([...h.app.spiderRunOf(h.app.leveled).rows.values()].map(r => [r.S, r.F])), a, 'the plan on screen is replayed');
});

// ---------------------------------------------------------------- day grid
const H = 40;
const dmk = (durs, extra = []) => ({
  key: 'custom', name: 'day', unit: 'wd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, H) },
  resources: [{ id: 'R', name: 'R', cap: 1, rate: 0, color: '#000' }],
  activities: [...['A', 'B', 'C'].map((id, i) => ({ id, name: id, dur: durs[i], preds: [], req: { R: 1 }, cal: 'all7' })), ...extra.map(([id, dur]) => ({ id, name: id, dur, preds: [], req: { R: 1 }, cal: 'all7' }))],
  dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
});
const st = (h, ...ids) => ids.map(i => h.app.leveled.S[i]);
await t('day grid: a chosen version gives the AIRL order; its result is what the engine gives for that order', async () => {
  const { h, cuts } = await openWith([dmk([3, 2, 1]), dmk([1, 2, 3])]);
  await run(h, { method: 'standard' });
  eq(st(h, 'A', 'B', 'C'), [5, 3, 0], 'without the option the rule order of the open version (C B A): A 5, B 3, C 0');
  const r = await run(h, { method: 'previous', previousVersion: cuts[0].id });
  eq([r.status, r.engineRun], ['ok', 'airl'], 'the run is recorded');
  eq(st(h, 'A', 'B', 'C'), [0, 1, 3], 'with version 1 (A B C): A 0, B 1, C 3');
  const ref = E.airl(dmk([1, 2, 3]), ['A', 'B', 'C']);
  eq(st(h, 'A', 'B', 'C'), ['A', 'B', 'C'].map(i => ref.S[i]), 'cross-check: E.airl in that order');
  ok(!h.app.project.engineOptions, 'the options are not committed to the project (a re-level of the open version follows its own rule)');
});
await t('day grid: an activity the version does not have is placed by its early start; the others keep the version\'s order', async () => {
  const { h, cuts } = await openWith([dmk([3, 2, 1]), dmk([1, 2, 3], [['D', 1]])]);
  await run(h, { method: 'previous', previousVersion: cuts[0].id });
  const S = h.app.leveled.S;
  ok(S.A < S.B && S.B < S.C && S.D != null, 'A before B before C as in version 1, D scheduled (A ' + S.A + ', B ' + S.B + ', C ' + S.C + ', D ' + S.D + ')');
});
await t('day grid: the plan on screen is the version when none is chosen', async () => {
  const { h } = await openWith([dmk([1, 2, 3])]);
  h.app.order = ['A', 'B', 'C']; h.app.runLevel(false);
  eq(st(h, 'A', 'B', 'C'), [0, 1, 3], 'on screen: A B C');
  h.app.order = E.makeOrder(h.app.project, 'LST');
  await run(h, { method: 'previous' });
  eq(st(h, 'A', 'B', 'C'), [0, 1, 3], 'Previous version replays it, not the rule order (C B A)');
});
await t('day grid: nothing to start from is reported, a missing version aborts', async () => {
  const { h } = await openWith([dmk([1, 2, 3])]);
  const un = await run(h, { method: 'previous' });
  eq([un.status, un.note, !!h.app.leveled], ['unsupported', 'no-previous', false], 'no plan, no version: nothing runs');
  const ab = await run(h, { method: 'previous', previousVersion: 4242 });
  eq([ab.status, (ab.abortItems || []).map(a => a.rule)], ['aborted', ['prevVersionMissing']], 'a missing version aborts');
});
await t('day grid: Advanced runs the AIRL pass', async () => {
  const { h } = await openWith([dmk([1, 2, 3])]);
  const a = await run(h, { method: 'advanced' }), s = JSON.stringify(h.app.leveled.S);
  const b = await run(h, { method: 'standard' });
  eq([a.status, a.engineRun, s === JSON.stringify(h.app.leveled.S)], ['ok', 'airl', true], 'same plan as Standard (the documented probes)');
  ok(b.status === 'ok', 'standard ran');
});
// ---------------------------------------------------------------- Storage = File (L-06): the previous version is read from a Spider project file
// The same hand calculation as the version store (A Mon, C Tue-Wed, B Thu): the file holds version 1 (C 8 h), the open version has C 16 h.
// ASSUMED: a file carries no placement order either, so it is levelled with the default options on load (a .sprj keeps no saved levelling).
const spFile = (cH) => new TextEncoder().encode(JSON.stringify(build({ acts: [act('A', 8), act('B', 8), act('C', cH)], links: [], over: { resources: [{ Code: 'R1', Name: 'R1', Number: '1', Calen: 'CAL' }], assigns: ['A', 'B', 'C'].map(c => ({ OperCode: c, ResCode: 'R1', Number: '1', Load: '100' })) } }))).buffer;
await t('file: a Spider project file gives the same order as the same version from the store', async () => {
  const { h } = await openWith([spmk(16)]);
  const rd = readPrevFile('v1.json', spFile(8));
  ok(rd.ok && rd.project.activities.length === 3, 'the file is read: ' + JSON.stringify(rd.error || rd.project.activities.length));
  const r = await run(h, { method: 'previous', previousFile: 'v1.json' });
  eq([r.status, r.engineRun], ['ok', 'spider-advance'], 'the run is recorded');
  eq(['A', 'B', 'C'].map(c => day(h.app.spiderRunOf(h.app.leveled), c)).join(' '), '01-01 01-02 01-03', 'with the file: A Mon, B Tue, C Wed (as with version 1 from the store)');
});
await t('file: a file that was not read, or an unreadable one, aborts the run', async () => {
  const { h } = await openWith([spmk(16)]);
  const none = await run(h, { method: 'previous', previousFile: 'never-picked.sprj' });
  eq([none.status, (none.abortItems || []).map(a => a.rule)], ['aborted', ['prevVersionMissing']], 'a file name nobody read: prevVersionMissing');
  const empty = await run(h, { method: 'previous', previousFile: '' });
  eq([empty.status, (empty.abortItems || []).map(a => a.rule)], ['aborted', ['prevVersionMissing']], 'Storage File with no file picked: prevVersionMissing');
  const bad = readPrevFile('junk.json', new TextEncoder().encode('{"x":1}').buffer);
  ok(!bad.ok && /activities/.test(bad.error), 'a file that is not a schedule is refused with the reader message: ' + bad.error);
  eq((await run(h, { method: 'previous', previousFile: 'junk.json' })).status, 'aborted', 'and cannot be run');
  ok(!h.app.leveled, 'nothing was levelled');
});
await t('file: the day grid reads the order of a file too; the record keeps the name only', async () => {
  const { h } = await openWith([dmk([1, 2, 3])]);
  ok(readPrevFile('d.json', spFile(8)).ok, 'file read');
  const r = await run(h, { method: 'previous', previousFile: 'd.json' });
  eq([r.status, r.engineRun], ['ok', 'airl'], 'day grid: the AIRL pass in the file order');
  eq([normalizeRcsOptions({ previousFile: 'a.sprj' }).previousFile, normalizeRcsOptions({ previousFile: '' }).previousFile, normalizeRcsOptions({ previousFile: 5 }).previousFile, normalizeRcsOptions(null).previousFile], ['a.sprj', '', null, null], 'previousFile: a name, "" = File chosen with none picked, else null (the version store)');
  ok(/PROJSETPRECPROJ\(a\.sprj, 0, file\)/.test(rcsScriptLine({ method: 'previous', previousFile: 'a.sprj' }, { code: 'a.sprj', ver: 0, storage: 'file' })), 'script line names the file');
});
await t('flags: previousVersion stays yes', () => { eq(RCS_SUPPORT.previousVersion, 'yes', 'previousVersion flag'); });

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
