// Projects store: catalog clones, versions, guards, payload round trip.
// Usage: node scripts/test-projects.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import { createStore, reviveProject, serializeProject, isDemoGalleryProject, latestCutoff } from '../src/projects/store.ts';
import { categorize, resolveLibraryFile } from '../library.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = async (fn, re, m) => { try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' → ' + e.message); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const api = createStore({ E, storage: mem(), fetchText: async (n) => fs.readFileSync('public/uploads/' + n, 'utf8') });

console.log('payload round trip');
for (const k of ['construction', 'j30', 'j120']) {
  const p = E.datasets[k]();
  const r = reviveProject(E, serializeProject(p));
  const m0 = E.solveCPM(p).makespan; ok(m0 > 0 && E.solveCPM(r).makespan === m0, k + ' CPM makespan survives serialize/revive');
}
const cal = E.makeCalendar('x', 'x', [1, 1, 1, 1, 1, 0, 0], 0, 40, { nonWorkDays: [3], workDays: [5] });
const rc = reviveProject(E, serializeProject({ calendars: { x: cal }, activities: [] })).calendars.x;
ok(rc.isWork[3] === 0 && rc.isWork[5] === 1, 'calendar exceptions survive');

console.log('create / clone');
const blank = await api.createProject({ from_template: 'blank' });
ok(blank.kind === 'my' && blank.code === 'NEW' && blank.cutoffs.length === 1 && blank.cutoffs[0].label === 'Update 1', 'blank → my, NEW, Update 1');
ok(E.solveCPM((await api.loadVersion(blank.cutoffs[0].id)).project).ok, 'blank payload solves');
const b2 = await api.createProject({ from_template: 'blank' });
ok(b2.code === 'NEW-2', 'unique code suffix: ' + b2.code);
const demo = await api.createProject({ from_template: 'demo-j30' });
ok(demo.kind === 'demo' && isDemoGalleryProject(demo) && /copy$/.test(demo.name), 'demo clone → kind demo, " copy"');
const plab = await api.createProject({ from_template: 'demo-j12051' });
ok(plab.cutoffs[0].activity_count > 100, 'j12051_2 catalog loads from .sm (' + plab.cutoffs[0].activity_count + ' acts)');
const tut = await api.createProject({ from_template: 'tutorial' });
ok(isDemoGalleryProject(tut), 'tutorial lands on Demos shelf');
ok((await api.projects()).every(p => p.kind !== 'catalog'), 'list never returns catalog rows');

console.log('versions');
const c1 = demo.cutoffs[0];
const v2 = await api.saveVersion(c1.id, {});
ok(v2.ver === 2 && v2.label === 'Update 2' && v2.cutoff_date > c1.cutoff_date, 'save-version → ver 2, next period ' + v2.cutoff_date);
const edited = (await api.loadVersion(c1.id)).project; edited.activities[1].dur += 5;
const v3 = await api.saveVersion(v2.id, { project: edited, startDate: '2025-01-06' });
const back = await api.loadVersion(v3.id);
ok(back.project.activities[1].dur === edited.activities[1].dur && back.startDate === '2025-01-06', 'working state saved into new version');
ok((await api.loadVersion(c1.id)).project.activities[1].dur === edited.activities[1].dur - 5, 'source version untouched');
await throws(() => api.saveVersion(c1.id, { cutoff_date: v2.cutoff_date }), /already exists/, 'duplicate date refused');
await api.patchCutoff(c1.id, { cutoff_date: '2020-01-03', notes: 'n' });
ok((await api.projects()).find(p => p.id === demo.id).cutoffs.length === 3, 'date change does not clone');
await api.patchCutoff(v2.id, { parity: { state: 'failed', mismatches: 4 } });
{
  const cv = (await api.projects()).find(p => p.id === demo.id).cutoffs.find(c => c.id === v2.id);
  ok(cv.parity.state === 'failed' && cv.parity.mismatches === 4 && cv.parity.at && cv.label === v2.label, 'parity result recorded on its version');
}

{
  ok(api.readParity(c1.id).state === 'not_checked', 'parity read: not checked before any run');
  const pr = await api.runParity(c1.id, () => ({ state: 'passed', mismatches: 0 }));
  ok(pr.state === 'passed' && api.readParity(c1.id).state === 'passed' && api.readParity(c1.id).at, 'parity run recorded and read back');
  const st1 = api.markParityStale(c1.id, 'activity edited');
  ok(st1.state === 'stale' && st1.was === 'passed' && st1.reason === 'activity edited', 'mark-stale keeps the previous state');
  ok(api.markParityStale(c1.id).stale_at === st1.stale_at, 'mark-stale twice is a no-op');
  ok(api.markParityStale(v3.id) === null, 'mark-stale on a never-checked version does nothing');
  ok((await api.runParity(c1.id, () => ({ state: 'failed', mismatches: 2 }))).state === 'failed' && !api.readParity(c1.id).was, 're-run clears stale');
}

console.log('records');
{
  const cid = c1.id;
  const r1 = await api.saveRecord(cid, 'setup', { ldRate: 5 }, { carry: true });
  const r2 = await api.saveRecord(cid, 'scenario', { name: 'A' });
  ok(r1.id === 1 && r2.id === 1, 'new rows get ids per kind');
  await api.saveRecord(cid, 'setup', { ...r1, ldRate: 7 });
  ok((await api.loadRecords(cid, 'setup')).length === 1 && (await api.loadRecords(cid, 'setup'))[0].ldRate === 7, 'save with id updates in place');
  ok((await api.loadRecords(cid, 'none')).length === 0, 'unknown kind → empty list');
  const v4 = await api.saveVersion(cid, { cutoff_date: '2031-01-01' });
  ok((await api.loadRecords(v4.id, 'setup'))[0]?.ldRate === 7 && (await api.loadRecords(v4.id, 'scenario')).length === 0, 'carried kind copied into new version, others stay');
  await api.saveRecord(v4.id, 'setup', { id: 1, ldRate: 9 });
  ok((await api.loadRecords(cid, 'setup'))[0].ldRate === 7, 'editing the new version leaves the older one unchanged');
  ok(await api.deleteRecord(cid, 'scenario', 1) && (await api.loadRecords(cid, 'scenario')).length === 0, 'delete by kind + id');
  ok(!(await api.deleteRecord(cid, 'scenario', 1)), 'delete of a missing row → false');
  await throws(() => api.saveRecord(99999, 'setup', {}), /not found/, 'unknown version refused');
}

console.log('delete guards');
await throws(() => api.deleteProject(demo.id, 'WRONG'), /does not match/, 'typed code must match');
await api.deleteProject(b2.id, 'new-2');
await throws(() => api.deleteProject(blank.id, 'NEW'), /last remaining/, 'last my project kept');
const dup = await api.duplicateProject(demo.id);
ok(dup.kind === 'my' && dup.cutoffs.length === 4 && dup.code !== demo.code, 'duplicate copies every version');
await api.deleteProject(demo.id, demo.code);
ok((await api.loadVersion(dup.cutoffs[0].id)).project.activities.length === 32, 'duplicate survives source delete');
ok(api.audit().length === 2, 'deletes audited');
ok((await api.loadRecords(dup.cutoffs[0].id, 'setup'))[0]?.ldRate === 7, 'duplicate copies records');
await throws(() => api.patchProject(dup.id, { code: 'NEW' }), /already used/, 'code stays unique on edit');

console.log('project folders');
const CATS = {
  'P1 Project/plan.xer': 'p6', 'SP Demo/1km_road_1.xer': 'p6', 'P6 24.12/EC00501.XER': 'p6',
  'psplib/j30.sm/j301_1.sm': 'psplib', 'planlabai_dataset/sm_and_xer-20240717/j30.tgz/j3010_1.xer': 'psplib', 'j12051_2.xer': 'psplib', 'psplib/any.xer': 'psplib',
  'Excel gantt chart/Rev 08.xlsm': 'excel', 'a/b.xlsx': 'excel', 'P1 Project/x.xlsb': 'excel',
  'SP Demo/1km_road_1.json': 'spider', 'SP Demo/Building.001.sprj': 'spider',
  'x/deck.pptx': 'other', 'note.txt': 'other', 'x.zip': 'other', 'x.pdf': 'other',
};
for (const [rel, cat] of Object.entries(CATS)) ok(categorize(rel) === cat, rel + ' → ' + cat);
ok(resolveLibraryFile(0, '../outside.xer') === null && resolveLibraryFile(0, '..') === null && resolveLibraryFile(9, 'a.xer') === null, 'library file paths cannot leave their folder');

console.log('earned schedule and volatility self-tests (T-35-09, also on the Validation tab)');
{
  const { trendSelfTests } = await import('../src/analysis/forensics/selftest.ts');
  const T = trendSelfTests();
  ok(T.length === 4, 'four trend self-tests');
  for (const t of T) ok(t.pass && typeof t.ms === 'number', t.name + ': expected ' + t.expected + ', got ' + t.got);
}

console.log('audit log (T-12-05): append-only, per project, CSV');
{
  const { createAuditLog, auditCsv, diffProjects } = await import('../src/projects/auditLog.ts');
  const storage = mem();
  let t = Date.UTC(2026, 8, 30, 8, 0);
  const log = createAuditLog({ storage, clock: () => t++ });
  ok(typeof log.update === 'undefined' && typeof log.delete === 'undefined' && typeof log.remove === 'undefined', 'the log has no edit or delete path');
  const p0 = E.buildConstruction();
  const p1 = { ...p0, activities: p0.activities.map((a, i) => i === 3 ? { ...a, dur: a.dur + 2 } : a) };
  const changes = diffProjects(p0, p1);
  ok(changes.length === 1 && changes[0].field === 'duration' && changes[0].after === String(p0.activities[3].dur + 2), 'diff lists the changed duration with before and after');
  const r = log.append({ user: 'planner', project: 'RIV', version: 'Update 1', text: 'Extend #A04 by 2 days', before: '120d', after: '122d', changes });
  log.append({ user: 'planner', project: 'OTHER', text: 'x', before: '1', after: '1', changes: [] });
  ok(r.seq === 1 && r.at === Date.UTC(2026, 8, 30, 8, 0) && r.action === 'accept', 'a row carries sequence, time and action');
  const rows = log.list('RIV');
  ok(rows.length === 1 && rows[0].user === 'planner' && rows[0].text.includes('#A04'), 'list is per project');
  let frozen = false; try { rows[0].user = 'x'; } catch { frozen = true; }
  ok((frozen || rows[0].user === 'planner') && log.list('RIV')[0].user === 'planner', 'a listed row cannot be changed');
  const csv = auditCsv(rows);
  ok(csv.split('\n')[0].startsWith('time,user,project') && csv.includes('Extend #A04 by 2 days') && csv.includes(',duration,'), 'CSV has the header, proposal text and the changed value');
  ok(createAuditLog({ storage }).list().length === 2, 'rows survive a reload');
}

console.log('folder picker fallback (T-07-04): a picked folder groups like the dev-server shelf');
{
  const { pickedLibrary, entriesFromInput, entriesFromHandle, shapeLibrary } = await import('../src/projects/libraryCats.ts');
  const paths = ['Jobs/a.xer', 'Jobs/j301_1.xer', 'plan.xlsx', 'Spider/road.json', 'bench/j30.sm', 'deck.pptx', '.DS_Store', 'Jobs/._a.xer'];
  const input = paths.map(p => ({ webkitRelativePath: 'Picked/' + p, size: 2048, lastModified: 1 }));
  const { dir, entries } = entriesFromInput(input);
  ok(dir === 'Picked' && entries[0].rel === 'Jobs/a.xer' && entries[0].file === input[0], '<input webkitdirectory> paths become folder-relative, keeping the File');
  const lib = pickedLibrary(dir, entries);
  const cat = (n) => lib.files.find(f => f.name === n).cat;
  ok(cat('a.xer') === 'p6' && cat('j301_1.xer') === 'psplib' && cat('plan.xlsx') === 'excel' && cat('road.json') === 'spider' && cat('j30.sm') === 'psplib' && cat('deck.pptx') === 'other', 'P6, PSPLIB, Excel, Spider and other files fall in the dev-server categories');
  ok(lib.roots[0].hidden === 2 && lib.files.length === 6 && lib.roots[0].picked, 'dot files are counted as hidden, not listed');
  ok(lib.files.find(f => f.name === 'a.xer').dir === 'Jobs' && lib.files.find(f => f.name === 'plan.xlsx').dir === '(top folder)', 'files group by sub-folder with the top folder label');
  const served = shapeLibrary({ roots: [{ dir: 'C:/x/Picked' }], files: entries.filter(e => !e.rel.includes('/.') && !e.rel.startsWith('.')).map(e => ({ root: 0, rel: e.rel, size: e.size, mtime: e.mtime, cat: categorize(e.rel) })) });
  ok(JSON.stringify(served.files.map(f => [f.name, f.dir, f.cat]).sort()) === JSON.stringify(lib.files.map(f => [f.name, f.dir, f.cat]).sort()), 'the picked folder and the dev-server listing of the same folder give the same shelf');
  const dirH = (name, kids) => ({ kind: 'directory', name, async *values() { yield* kids; } });
  const fileH = (name) => ({ kind: 'file', name, getFile: async () => ({ size: 10, lastModified: 2, name }) });
  const fromHandle = await entriesFromHandle(dirH('Picked', [fileH('plan.xlsx'), dirH('Jobs', [fileH('a.xer')])]));
  ok(fromHandle.map(e => e.rel).sort().join() === 'Jobs/a.xer,plan.xlsx' && fromHandle[0].file, 'showDirectoryPicker() handles walk to the same relative paths');
  const src = fs.readFileSync('src/projects/FolderLibrary.tsx', 'utf8');
  ok(src.includes('showDirectoryPicker') && src.includes('webkitdirectory') && src.includes("'projects.pick_folder'"), 'the shelf offers Pick a folder with both browser paths');
}

console.log('F23 local store fallback');
{
  const { createFromProperties } = await import('../src/workspace/logic/createProject.ts');
  const storage = mem(), calls = [];
  const localDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    const host = {
      E,
      wsGuard: run => run(),
      projLoad() { return this.projApi.projects(); },
      async projOpen(row, cutoff) {
        calls.push('project');
        this.opened = await this.projApi.loadVersion(cutoff);
        return row.cutoffs[0].label === 'Initial review';
      },
      setState: (_update, done) => done(),
      wsProjectKey: () => 'p:1',
      wsLoadFor: () => calls.push('layout'),
      wsOpen: (id) => calls.push(id),
    };
    const created = await createFromProperties(host, {
      code: 'LOCAL', name: 'Local review plan', label: 'Initial review',
      dataDate: '2026-01-05', targetDate: '2026-01-30', dataTime: '08:00', targetTime: '18:00',
      cal: 'wd5', fmt: 'yyyy-mm-dd', crit: 0, dur: 5, template: 'blank',
    });
    const reopened = createStore({ E, storage, fetchText: async () => '' });
    ok(created?.code === 'LOCAL' && (await reopened.projects())[0].cutoffs[0].label === 'Initial review', 'creates and reopens a browser project without a supplied projApi');
    ok(host.opened.startDate === '2026-01-05' && host.opened.project.ext.F23.targetTime === '18:00', 'dates and properties survive opening the local version');
    ok(calls.join(',') === 'project,layout,F23', 'loads the project layout before opening its F23 window');
  } finally {
    if (localDescriptor) Object.defineProperty(globalThis, 'localStorage', localDescriptor);
    else delete globalThis.localStorage;
  }
}

console.log('F23 delayed remote store');
{
  const { createFromProperties } = await import('../src/workspace/logic/createProject.ts');
  const KEY = 'airl.projects.v1';
  const tracked = () => {
    const inner = mem();
    const writes = [];
    return {
      writes,
      getItem: inner.getItem,
      setItem: (k, v) => { writes.push(k); inner.setItem(k, v); },
      removeItem: inner.removeItem,
    };
  };
  const local = tracked();
  const remote = tracked();
  const calls = [];
  let settle;
  const ready = new Promise((resolve) => { settle = resolve; });
  const host = {
    E,
    projApi: createStore({ E, storage: local, fetchText: async () => '' }),
    whenStorageReady: () => ready.then(() => {
      host.projApi = createStore({ E, storage: remote, fetchText: async () => '' });
    }),
    wsGuard: run => run(),
    projLoad() { return this.projApi.projects(); },
    async projOpen(row, cutoff) {
      calls.push('project');
      this.opened = await this.projApi.loadVersion(cutoff);
      return true;
    },
    setState: (_update, done) => done(),
    wsProjectKey: () => 'p:wait',
    wsLoadFor: () => calls.push('layout'),
    wsOpen: (id) => calls.push(id),
  };
  const localWritesAtStart = local.writes.length;
  const pending = createFromProperties(host, {
    code: 'WAIT1', name: 'Wait remote plan', label: 'Initial review',
    dataDate: '2026-01-05', targetDate: '2026-01-30', dataTime: '08:00', targetTime: '18:00',
    cal: 'wd5', fmt: 'yyyy-mm-dd', crit: 0, dur: 5, template: 'blank',
  });
  await new Promise((r) => setTimeout(r, 40));
  const localIndexWhilePending = JSON.parse(local.getItem(KEY) || '{}');
  ok(local.writes.length === localWritesAtStart, 'does not write the local store while remote init is pending');
  ok(!(localIndexWhilePending.projects || []).some((p) => p.code === 'WAIT1'), 'no silent local fallback during the wait');
  ok(remote.writes.length === 0, 'does not write remote until storage is ready');
  settle();
  const created = await pending;
  const remoteIndex = JSON.parse(remote.getItem(KEY) || '{}');
  const localIndexAfter = JSON.parse(local.getItem(KEY) || '{}');
  ok(created?.code === 'WAIT1', 'create returns after remote store is ready');
  ok((remoteIndex.projects || []).filter((p) => p.code === 'WAIT1').length === 1, 'one durable remote project');
  ok(!(localIndexAfter.projects || []).some((p) => p.code === 'WAIT1'), 'local store still has no WAIT1 copy');
  ok(calls.join(',') === 'project,layout,F23', 'opens F23 from the remote store');
}

console.log('parent proposal on import (US-EN01): activity-ID overlap, two consecutive monthly revisions');
{
  const { idOverlap, proposeParent, findParent, idsOf, blockedReason, OVERLAP_MIN } = await import('../src/projects/parentMatch.ts');
  const { synthProject } = await import('./synth-fixtures.mjs');
  const { projectToXER, xerToProject } = await import('../src/io/xer.js');
  const { projectActions } = await import('../src/state/projects.js');
  // R1: 400 activities. R2 (next month): the last 8 are gone, 9 new ones follow activity 10, and the file is renamed
  // (a short name that changes every month, like R518 -> R519-6): 392 of 409 IDs shared.
  const r1 = synthProject(11, 400);
  const r2 = synthProject(11, 400);
  r2.name = 'Synthetic project R2';
  r2.activities.splice(392);
  for (let i = 0; i < 9; i++) r2.activities.push({ id: 'NEW' + String(i + 1).padStart(3, '0'), name: 'Added in month 2 ' + i, dur: 3, preds: [{ id: r2.activities[10].id, type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: 'Structure' });
  const xer = (p, start) => projectToXER(p, E.solveCPM(p), { cpm: E.solveCPM(p), start });
  const x1 = xer(r1, '2027-01-04'), x2 = xer(r2, '2027-02-01');
  const i1 = xerToProject(x1), i2 = xerToProject(x2);
  const unrelated = synthProject(77, 400); unrelated.activities.forEach(a => { const n = 'ZZ' + a.id; unrelated.activities.forEach(b => b.preds.forEach(p => { if (p.id === a.id) p.id = n; })); a.id = n; });
  const iU = xerToProject(xer(unrelated, '2027-01-04'));

  const o = idOverlap(idsOf(i2.project), idsOf(i1.project));
  ok(o.shared === 392 && o.total === 401, 'R1 -> R2: ' + o.shared + ' of ' + o.total + ' activity IDs shared (' + Math.round(o.ratio * 100) + '%)');
  ok(o.ratio >= OVERLAP_MIN && idOverlap(idsOf(iU.project), idsOf(i1.project)).shared === 0, 'a monthly revision is far above the ' + OVERLAP_MIN * 100 + '% threshold; an unrelated project shares nothing');
  const ids = (n, from = 0) => new Set(Array.from({ length: n }, (_, i) => 'A' + (from + i)));
  ok(idOverlap(ids(100), ids(100, 40)).ratio === 0.6 && idOverlap(ids(10), ids(100)).ratio === 0.1, 'overlap is shared / the larger set, so a small export of a big project is not mistaken for its revision');
  const cand = (n, ver = 1, from = 0) => ({ project: { id: n + from, code: 'P' + n + '-' + from, name: 'P' + n, cutoffs: [{ id: n, ver }] }, cutoff: { id: n, ver }, ids: ids(n, from) });
  ok(proposeParent(ids(100, 40), [cand(100)]) && !proposeParent(ids(100, 41), [cand(100)]), 'exactly 60% is proposed, 59% is not');
  ok(proposeParent(ids(2), [cand(2)]) === null && proposeParent(ids(3), [cand(3)]).shared === 3, 'two shared generic IDs are not evidence; three are');
  ok(proposeParent(ids(100), [cand(100, 1, 30), cand(100, 1, 10), cand(100, 1, 60)]).project.code === 'P100-10' && proposeParent(ids(100), [cand(100, 4)]).next === 'Update 5', 'the best overlap wins, and the next version number follows the latest');

  // the library: R1 saved as a project (with its SchedMate ID), plus an archived project and a demo
  const store = createStore({ E, storage: mem(), fetchText: async () => '', plan: 'free', user: 'planner' });
  const lib = await store.createProject({ project: i1.project, code: 'R1', name: 'Library project', schedmateId: 'sm-test-1' });
  ok(lib.identity && lib.identity.schedmateId === 'sm-test-1' && /^SM-/.test(lib.identity.short), 'a file import keeps its own SchedMate ID, with a short name of its own (not proj_short_name)');
  const find = (project, rows) => findParent({ ids: idsOf(project), rows: rows || [], loadVersion: (cid) => store.loadVersion(cid) });
  const rows = await store.projects();
  const m = await find(i2.project, rows);
  ok(m && m.project.id === lib.id && m.shared === 392 && m.next === 'Update 2' && m.blocked === null, 'findParent proposes the library project: ' + (m && m.shared) + ' of ' + (m && m.total) + ', next ' + (m && m.next));
  ok((await find(iU.project, rows)) === null, 'an unrelated project gets no proposal');
  ok((await find(i2.project, rows.map(p => ({ ...p, kind: 'demo' })))) === null, 'demos are never proposed as a parent');
  ok((await find(i2.project, rows.map(p => ({ ...p, archived_at: '2027-01-01T00:00:00.000Z' })))).blocked === 'archived', 'an archived parent is proposed but flagged: archived and read-only');
  ok(blockedReason({ id: 7 }, [7]) === 'read-only' && blockedReason({ id: 7 }, []) === null, 'a read-only parent (beyond the plan limit) is flagged');

  console.log('import flow in the app: prompt, attach as Update N (no slot), or a new project');
  const mkApp = () => {
    const app = { ...projectActions, projApi: createStore({ E, storage: mem(), fetchText: async () => '', plan: { activeLimit: 2, archivesPerWeek: 2 }, user: 'planner' })/* free pinned to 2: the full-plan cases need a small cap */, pushUpdate() {}, projErr(e) { app.err = e.message; }, setCustom(kind, name, project, meta) { app._custom = { kind, name, project, meta: meta || {}, raw: null }; }, initDataset() {},
      state: { projRows: [], projUi: {}, datasetKey: 'custom', tab: 'projects' },
      setState(p) { Object.assign(app.state, typeof p === 'function' ? p(app.state) : p); } };
    return app;
  };
  const app = mkApp();
  const imp = async (a, name, i, xerText) => { a._custom = { kind: 'XER', name, project: i.project, meta: i.meta, xer: xerText }; await a.projFromImport('XER', name, i.project, i.meta); };
  await imp(app, 'R1.xer', i1, x1);
  ok(!app.state.projUi.parentFor && (await app.projApi.projects()).length === 1, 'the first file has no parent: a new project, no prompt');
  const lib1 = (await app.projApi.projects())[0];
  ok(lib1.identity.schedmateId && /^sm-/.test(lib1.identity.schedmateId), 'it was created with a SchedMate ID');
  await app.projLoad();
  await imp(app, 'R2.xer', i2, x2);
  const pf = app.state.projUi.parentFor;
  ok(pf && pf.code === lib1.code && pf.shared === 392 && pf.next === 'Update 2' && !pf.blocked && (await app.projApi.projects()).length === 1, 'R2 shares 392 IDs with it: the prompt is raised and nothing is saved yet: ' + (pf && pf.shared + ' of ' + pf.total));
  ok((app.projVals().parentFor || {}).next === 'Update 2' && typeof app.projVals().chooseParent === 'function', 'the Projects dialogs read the prompt from pv.parentFor and answer with pv.chooseParent');
  // fill the free plan so a new project would be refused: revisions must not need a slot
  await app.projApi.createProject({ from_template: 'blank' });
  ok(app.projApi.planStatus().used === 2 && app.projApi.planStatus().free === 0, 'the free plan is now full (2 of 2)');
  await app.projParentChoose('attach');
  const after = (await app.projApi.projects()).find(p => p.id === lib1.id);
  ok(!app.state.projUi.parentFor && after.cutoffs.length === 2 && after.cutoffs[1].label === 'Update 2' && app.projApi.planStatus().used === 2, 'Attach: Update 2 of the same project, on a full plan, taking no slot');
  ok(after.cutoffs[1].cutoff_date === '2027-02-01' || after.cutoffs[1].cutoff_date > after.cutoffs[0].cutoff_date, 'the version takes the file\'s data date (' + after.cutoffs[1].cutoff_date + ')');
  const { loadSourceXer: loadSrc } = await import('../src/projects/sourceXer.ts');
  ok(loadSrc(app.projApi, after.cutoffs[1].id).xer === x2 && loadSrc(app.projApi, after.cutoffs[0].id).xer === x1, 'each version kept the file it was imported from');
  await app.projLoad();
  ok(await app.projOpen((await app.projApi.projects()).find(p => p.id === lib1.id), after.cutoffs[0].id) && app._custom.xer === x1 && app._custom.proj.cutoffId === after.cutoffs[0].id, 'opening a stored version puts its source XER back on the open schedule (_custom.xer), so parity and write-back see the file after a reload');
  // the same file again, answered "new project": refused on the full plan like any new project (it takes a slot)
  await imp(app, 'R2b.xer', i2, x2);
  ok(app.state.projUi.parentFor && app.state.projUi.parentFor.next === 'Update 3', 'the same file again is proposed as Update 3');
  await app.projParentChoose('new');
  ok(/Free plan: 2 active projects/.test(app.err || '') && (await app.projApi.projects()).length === 2, 'Create a new project takes a slot: refused on the full plan, nothing saved');
  await imp(app, 'R2c.xer', i2, x2);
  await app.projParentChoose('cancel');
  ok(!app.state.projUi.parentFor && (await app.projApi.projects()).length === 2 && !app._parentPending, 'Keep open, do not save: nothing is stored');

  console.log('review F117: Save version says so at once and ignores a second click while it runs');
  let release, calls = 0;
  const toasts = [];
  const sv = { ...projectActions, toastUndo(t) { toasts.push(t); }, projErr() {}, projActive: () => null, projLoad: async () => [], state: {},
    projApi: { saveVersion: () => { calls++; return new Promise(r => { release = () => r({ id: 9, label: 'Update 2', cutoff_date: '2027-02-01' }); }); } } };
  const first = sv.projSaveVersion(1);
  const second = await sv.projSaveVersion(1);
  ok(toasts[0] === 'Saving version…' && calls === 1 && second === null, 'the first click toasts at once; the second is ignored: ' + JSON.stringify(toasts) + ', ' + calls + ' save(s)');
  release();
  ok((await first).id === 9 && toasts.at(-1) === 'Saved Update 2 · data date 2027-02-01', 'when it lands the toast names the version and its data date');
  sv.projApi.saveVersion = async () => { calls++; throw new Error('disk full'); };
  ok((await sv.projSaveVersion(1)) === null && calls === 2 && !sv._savingVersion, 'a failed save releases the guard, so the user can retry');

  console.log('review F106: Save version keeps the open schedule\'s data date, not the next period');
  const dv = mkApp();
  await imp(dv, 'D1.xer', i1, x1);
  await dv.projLoad();
  const row = (await dv.projApi.projects())[0], c0 = row.cutoffs[0];
  ok(await dv.projOpen(row, c0.id), 'the version is open');
  dv.project = { ...dv._custom.project, dataDate: 10 };
  dv.startUTC = () => Date.UTC(2027, 0, 1); dv.toastUndo = () => {};
  const sd = await dv.projNewUpdate(c0.id);
  ok(sd && sd.cutoff_date === '2027-01-11', 'data date day 10 from 1 Jan 2027 saves as 2027-01-11: ' + (sd && sd.cutoff_date));
  const sd2 = await dv.projNewUpdate(sd.id);
  ok(sd2 && sd2.cutoff_date !== '2027-01-11', 'a date another version already has falls back to the next period: ' + (sd2 && sd2.cutoff_date));

  console.log('WF-T04: the version chain runs forwards (older file = older version), whatever today is');
  // two monthly files from the past: rev 01 data date 2025-01-06, rev 02 data date 2025-02-03 (both before today)
  const x01 = xer(r1, '2025-01-06'), x02 = xer(r2, '2025-02-03');
  const j1 = xerToProject(x01), j2 = xerToProject(x02);
  ok(j1.meta.dataDate.startsWith('2025-01-06') && j2.meta.dataDate.startsWith('2025-02-03'), 'the synthetic files carry data dates 2025-01-06 and 2025-02-03');
  const fw = mkApp();
  await imp(fw, 'rev01.xer', j1, x01);
  const p01 = (await fw.projApi.projects())[0];
  ok(p01.cutoffs[0].cutoff_date === '2025-01-06', 'a project created by import dates its first version by the file data date, not today: ' + p01.cutoffs[0].cutoff_date);
  await fw.projLoad();
  await imp(fw, 'rev02.xer', j2, x02);
  await fw.projParentChoose('attach');
  const chain = (await fw.projApi.projects())[0];
  const byDate = [...chain.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)).map(c => c.label + '@' + c.cutoff_date);
  ok(JSON.stringify(byDate) === JSON.stringify(['Update 1@2025-01-06', 'Update 2@2025-02-03']), 'date order = update order (older -> newer): ' + byDate.join(', '));
  ok(latestCutoff(chain).label === 'Update 2', 'the latest version is the later file (Update 2), so a diff reads Update 1 -> Update 2');

  console.log('WF-T04: Save version on an unsaved open schedule (a Home import) files it as a project');
  const hs = mkApp();
  hs.setCustom('XER', 'rev01.xer', j1.project, j1.meta); hs._custom.xer = x01; hs.project = j1.project; hs.state.startDate = '2025-01-06';
  hs.toastUndo = (t) => { hs.toast = t; };
  const saved = await hs.projSaveOpen();
  const hp = (await hs.projApi.projects())[0];
  ok(saved && hp && hp.cutoffs.length === 1 && hp.cutoffs[0].cutoff_date === '2025-01-06' && hs._custom.proj && hs._custom.proj.cutoffId === hp.cutoffs[0].id, 'no saved project: Save version creates one, Update 1 dated 2025-01-06, and the open schedule is now that version');
  ok(/Update 1/.test(hs.toast || ''), 'and says so: ' + hs.toast);
  hs.startUTC = () => Date.UTC(2025, 0, 6);
  const again = await hs.projSaveOpen();
  ok(again && again.label === 'Update 1' && (await hs.projApi.projects())[0].cutoffs.length === 1, 'once saved, Save updates the current version in place (' + (again && again.label) + ')');
  const nextUp = await hs.projNewUpdate(hp.cutoffs[0].id);
  ok(nextUp && nextUp.label === 'Update 2' && (await hs.projApi.projects())[0].cutoffs.length === 2, 'explicit New update saves the next version (' + (nextUp && nextUp.label) + ')');
  const empty = mkApp(); empty.setCustom('PRJ', 'New project', { activities: [] }, {}); empty.project = { activities: [] }; empty.toastUndo = (t) => { empty.toast = t; };
  ok((await empty.projSaveOpen()) === null && (await empty.projApi.projects()).length === 0 && !!empty.toast, 'an empty start plan is not stored; the toast says why: ' + empty.toast);

  console.log('WF-T04: "Add as Update N of <project>" as one call the chat can make');
  const ch = mkApp();
  await imp(ch, 'rev01.xer', j1, x01);
  await ch.projLoad();
  ch.setCustom('XER', 'rev02.xer', j2.project, j2.meta); ch._custom.xer = x02; ch.project = j2.project; ch.state.startDate = '2025-02-03';
  const m2 = await ch.projUpdateMatch();
  ok(m2 && m2.next === 'Update 2' && m2.shared === 392 && m2.blocked === null && typeof m2.projectId === 'number', 'projUpdateMatch names the library project, Update 2 and the 392 shared IDs: ' + JSON.stringify(m2 && { code: m2.code, next: m2.next, shared: m2.shared }));
  const v2a = await ch.projAddAsUpdate(m2.projectId);
  const chp = (await ch.projApi.projects())[0];
  ok(v2a && v2a.label === 'Update 2' && v2a.cutoff_date === '2025-02-03' && chp.cutoffs.length === 2 && ch._custom.proj.cutoffId === v2a.id, 'projAddAsUpdate saves the open file as Update 2 dated 2025-02-03 and the open schedule becomes that version');
  ok(!ch.state.projUi.parentFor, 'no prompt: the chat already asked');
  const bad = mkApp(); bad.toastUndo = () => {};
  ok((await bad.projAddAsUpdate(999)) === null && /not found|unknown/i.test(bad.err || ''), 'an unknown project id is refused with an error the user sees: ' + bad.err);
}

{
  console.log('WF-T04: the forensic screens offer Save / Import version instead of a dead sentence; no demo rev labels on a real project');
  const src = (f) => fs.readFileSync('src/views/analysis/forensics/' + f, 'utf8');
  for (const f of ['Windows.tsx', 'HalfStep.tsx', 'Trend.tsx', 'Monthly.tsx', 'Tia.tsx']) ok(/<NeedVersions ctx=\{ctx\}/.test(src(f)), f + ' renders NeedVersions (Save current as version / Import a version file…)');
  const nv = src('NeedVersions.tsx');
  ok(nv.includes('onClick={st.saveOpen}') && nv.includes('onClick={st.importNext}') && /if \(ctx\.isDemo\) return null/.test(nv), 'the buttons call ctx.store.saveOpen / importNext, and never show on the demo');
  ok(/\{demo \|\| cur \? <span className="cap" data-testid="fx-path-caption">/.test(src('Windows.tsx')), 'Windows: the longest-path caption needs a real window, so the demo "rev 06 -> rev 07" never shows on a real project');
  const dash = fs.readFileSync('src/state/dashboard.ts', 'utf8');
  ok(dash.includes("saveOpen: () => this.projSaveOpen(), importNext: () => this.projImportNextClick()") && dash.includes("tr('ws.wfver.not_saved', { name: c.name })"), 'ctx.store carries saveOpen / importNext; an unsaved schedule is named "<file> (not saved)", never "—"');
  const ws = (await import('../src/i18n/ws/wfver.json', { with: { type: 'json' } })).default;
  ok(Object.keys(ws.en).length === Object.keys(ws.id).length && Object.keys(ws.en).every(k => /^ws\.wfver\.[a-z_]+$/.test(k) && ws.id[k]), 'every ws.wfver string exists in English and Indonesian (' + Object.keys(ws.en).length + ')');
}

{
  const tab = fs.readFileSync('src/projects/ProjectsTab.tsx', 'utf8');
  const en = (await import('../src/i18n/en.ts')).default, id = (await import('../src/i18n/id.ts')).default;
  const keys = ['parent_title', 'parent_text', 'parent_attach', 'parent_new', 'parent_cancel', 'parent_no_slot', 'parent_blocked_archived', 'parent_blocked_readonly', 'pending_slot', 'pending_slot_note'].map(k => 'projects.' + k);
  ok(tab.includes('data-testid="parent-prompt"') && tab.includes("pv.chooseParent('attach')") && tab.includes("pv.chooseParent('new')") && tab.includes('{pv.parentFor ? <ParentPrompt'), 'the Projects dialogs render the prompt with Attach / Create new / Keep open');
  ok(keys.every(k => en[k] && id[k] && id[k] !== en[k]) && /\{shared\}.*\{total\}.*\{next\}/.test(en['projects.parent_text']), 'its strings exist in English and Indonesian: "N of M activity IDs shared, attach as Update N"');
}

console.log('source XER kept with the version (parity survives a reload)');
{
  const { saveSourceXer, loadSourceXer, MAX_PACKED_CHARS } = await import('../src/projects/sourceXer.ts');
  const { synthProject } = await import('./synth-fixtures.mjs');
  const { projectToXER, xerToProject } = await import('../src/io/xer.js');
  const { makeAnalysisContext } = await import('../src/analysis/context.ts');
  const { parityFor } = await import('../src/analysis/parity/api.ts');
  const p = synthProject(11, 60), text = projectToXER(p, E.solveCPM(p), { cpm: E.solveCPM(p), start: '2027-01-04' });
  const shared = mem();
  const store = createStore({ E, storage: shared, fetchText: async () => '' });
  const imported = xerToProject(text);
  const pr = await store.createProject({ project: imported.project, name: 'Kept', code: 'KEPT' });
  const cid = pr.cutoffs[0].id;
  const res = saveSourceXer(store, cid, text, { name: 'kept.xer', meta: imported.meta });
  ok(res.saved === 'xer' && res.packed < text.length / 2, 'the XER is stored compressed (' + text.length + ' chars -> ' + res.packed + ')');
  const reloaded = createStore({ E, storage: shared, fetchText: async () => '' });
  ok(loadSourceXer(reloaded, cid).xer === text, 'after a reload (a new store on the same storage) the exact text comes back');
  const rows = await reloaded.projects();
  const ctxOf = (source) => makeAnalysisContext({ tab: 'assurance', subState: {}, v: {}, E, project: imported.project, datasetKey: 'custom', source, store: { api: reloaded, rows, openCutoffId: cid }, an: {} });
  const ctx = ctxOf({ kind: 'PRJ', name: 'Kept', xer: null });
  ok(ctx.source.xer === text && ctx.source.kind === 'PRJ' && ctx.parity.state === parityFor(text).state && ctx.parity.state !== 'unknown', 'a reopened version feeds ctx.source.xer, so parity reads "' + ctx.parity.state + '" instead of unknown');
  const bare = makeAnalysisContext({ tab: 'assurance', subState: {}, v: {}, E, project: imported.project, datasetKey: 'custom', source: { kind: 'PRJ', name: 'Kept', xer: null }, store: { api: createStore({ E, storage: mem(), fetchText: async () => '' }), rows, openCutoffId: cid }, an: {} });
  ok(bare.source.xer === null && bare.parity.state === 'unknown', 'with nothing stored the parity is "unknown", as before');
  const v2 = await reloaded.saveVersion(cid, {});
  ok(loadSourceXer(reloaded, v2.id) === null, 'a version saved from edits does not inherit the file (it is no longer that file)');
  // size guard
  const big = createStore({ E, storage: mem(), fetchText: async () => '' });
  const bp = await big.createProject({ project: imported.project, name: 'Big', code: 'BIG' });
  const g = saveSourceXer(big, bp.cutoffs[0].id, text, { name: 'big.xer', meta: imported.meta, maxChars: 100 });
  const kept = loadSourceXer(big, bp.cutoffs[0].id);
  ok(g.saved === 'dates' && kept.xer === null && kept.truncated && kept.dates.length === 60 && /cap/.test(kept.reason), 'above the cap only the P6 dates record is kept (' + kept.dates.length + ' activities), with the reason');
  const ctxBig = makeAnalysisContext({ tab: 'assurance', subState: {}, v: {}, E, project: imported.project, datasetKey: 'custom', source: { kind: 'PRJ', name: 'Big', xer: null }, store: { api: big, rows: await big.projects(), openCutoffId: bp.cutoffs[0].id }, an: {} });
  ok(ctxBig.parity.state === 'unknown' && /too large to keep/.test(ctxBig.parity.reason), 'parity then says the file was too large to keep and must be imported again');
  // quota: a storage that refuses large writes
  const store2 = createStore({ E, storage: (() => { const m = mem(); return { getItem: m.getItem, removeItem: m.removeItem, setItem(k, v) { if (/\.r\./.test(k) && String(v).length > 3000) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); m.setItem(k, v); } }; })(), fetchText: async () => '' });
  const q = await store2.createProject({ project: imported.project, name: 'Q', code: 'Q' });
  const rq = saveSourceXer(store2, q.cutoffs[0].id, text, { name: 'q.xer', meta: { p6Dates: {} } });
  ok(rq.saved === 'dates' || rq.saved === 'none', 'a full storage never throws: ' + rq.saved + ' (' + (rq.reason || '').slice(0, 30) + ')');
  ok(MAX_PACKED_CHARS > 100000 && MAX_PACKED_CHARS <= 2000000, 'the default cap suits a 5 MB localStorage (' + MAX_PACKED_CHARS + ' chars)');
}

console.log('WF-T21: a first version an import dated by the save date (before WF-T04) is re-dated by its data date, once');
{
  const { importRedates } = await import('../src/projects/redate.ts');
  const { projectActions } = await import('../src/state/projects.js');
  // the old import: a pre-WF-T04 row stored under the save date; such rows only exist in storage written before the
  // fix below, so the fixture states that date by hand (createProject itself now derives the file data date, DATE-01)
  const st = mem(), store = createStore({ E, storage: st, fetchText: async () => '' }), today = new Date().toISOString().slice(0, 10);
  const proj = { ...E.datasets.construction(), dataDate: 10 }; // day 0 = 2025-01-06 (Mon), data day 10 -> 2025-01-16
  const old = await store.createProject({ project: proj, code: 'REV01', name: 'Rev 01', industry: 'XER import', startDate: '2025-01-06', cutoff_date: today });
  const u2 = await store.saveVersion(old.cutoffs[0].id, { project: proj, startDate: '2025-01-06', cutoff_date: '2025-02-03' });
  ok(old.cutoffs[0].cutoff_date === today && u2.cutoff_date === '2025-02-03', 'the old format: Update 1 stored under the save date ' + today + ', Update 2 under its data date 2025-02-03 (so Update 2 sorted first)');
  const saves = [{ seq: 1, at: Date.parse(today + 'T09:30:00Z'), action: 'save', project: 'REV01', version: 'Update 1', message: 'new project from XER import' }];
  const fx = await store.redateImports(saves);
  const row = (await store.projects()).find(r => r.code === 'REV01'), c1 = row.cutoffs.find(c => c.ver === 1);
  ok(fx.length === 1 && c1.cutoff_date === '2025-01-16' && c1.redated && c1.redated.from === today, 'Update 1 re-dated by its data date 2025-01-16 (day 0 2025-01-06 + 10), the save date kept in redated.from: ' + JSON.stringify(c1.redated));
  ok(JSON.stringify([...row.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date)).map(c => c.label)) === '["Update 1","Update 2"]', 'the chain runs forwards again: Update 1 before Update 2');
  ok((await store.redateImports(saves)).length === 0 && (await store.projects()).find(r => r.code === 'REV01').cutoffs.find(c => c.ver === 1).cutoff_date === '2025-01-16', 'idempotent: a second run changes nothing');
  // a version the user dated by hand is never touched: the date edit marks it (dated_by), and a typed date is not the save date
  const hand = await store.createProject({ project: proj, code: 'REV09', name: 'Rev 09', industry: 'XER import', startDate: '2025-01-06', cutoff_date: today });
  await store.patchCutoff(hand.cutoffs[0].id, { cutoff_date: today, label: 'Update 1' }); // the same date re-saved from the dialog: not a hand date
  ok(!(await store.projects()).find(r => r.code === 'REV09').cutoffs[0].dated_by, 'saving the dialog with the date unchanged does not mark it');
  await store.patchCutoff(hand.cutoffs[0].id, { cutoff_date: '2025-03-01' });
  const hs2 = [{ at: Date.parse(today), action: 'save', project: 'REV09', version: 'Update 1', message: 'new project from XER import' }];
  ok((await store.redateImports(hs2)).length === 0 && (await store.projects()).find(r => r.code === 'REV09').cutoffs[0].cutoff_date === '2025-03-01', 'a hand-dated version keeps its date (dated_by: user)');
  // the pure rule, each guard on its own (rows as the store keeps them)
  const r0 = (over = {}, c = {}) => [{ id: 1, code: 'P', kind: 'my', industry: 'XER import', cutoffs: [{ id: 7, ver: 1, label: 'Update 1', cutoff_date: '2026-11-01', ...c }], ...over }];
  const sv = [{ at: '2026-11-01T10:00:00.000Z', action: 'save', project: 'P', version: 'Update 1', message: 'new project from XER import' }], dd = () => '2025-01-16';
  ok(JSON.stringify(importRedates(r0(), { dataDateOf: dd, saves: sv })) === JSON.stringify([{ projectId: 1, cid: 7, from: '2026-11-01', to: '2025-01-16' }]), 'pure: save date 2026-11-01, data date 2025-01-16 -> re-dated');
  ok(importRedates(r0(), { dataDateOf: dd, saves: [] }).length === 0, 'pure: no audit row of the import -> left alone (the stored date cannot be shown to be the save date)');
  ok(importRedates(r0({}, { cutoff_date: '2026-10-20' }), { dataDateOf: dd, saves: sv }).length === 0, 'pure: a stored date other than the save day (typed by the user) -> left alone');
  ok(importRedates(r0({ industry: 'Construction' }), { dataDateOf: dd, saves: sv }).length === 0 && importRedates(r0({}, { from: { id: 3 } }), { dataDateOf: dd, saves: sv }).length === 0, 'pure: not made by an import, or a copied version -> left alone');
  ok(importRedates(r0(), { dataDateOf: () => '2026-11-02', saves: sv }).length === 0 && importRedates(r0(), { dataDateOf: () => null, saves: sv }).length === 0, 'pure: a data date on or after the stored date, or none -> left alone');
  ok(importRedates([{ ...r0()[0], cutoffs: [...r0()[0].cutoffs, { id: 8, ver: 2, label: 'Update 2', cutoff_date: '2025-01-16' }] }], { dataDateOf: dd, saves: sv }).length === 0, 'pure: another version already on the data date -> left alone');
  // the app runs it once, on the first projects load, and says what it changed
  const ma = { ...projectActions, projApi: createStore({ E, storage: mem(), fetchText: async () => '' }), notes: [], pushUpdate(k, t, d) { ma.notes.push(t + ' · ' + d); }, projErr(e) { ma.err = e.message; },
    state: { projRows: [], projUi: {} }, setState(p) { Object.assign(ma.state, typeof p === 'function' ? p(ma.state) : p); }, projAuditRows: () => [{ at: Date.parse(today), action: 'save', project: 'OLD', version: 'Update 1', message: 'new project from XER import' }] };
  await ma.projApi.createProject({ project: proj, code: 'OLD', name: 'Old', industry: 'XER import', startDate: '2025-01-06', cutoff_date: today }); // a row as pre-WF-T04 code stored it: the save date
  await ma.projLoad(); await ma.projLoad();
  ok(ma.state.projRows[0].cutoffs[0].cutoff_date === '2025-01-16' && ma.notes.length === 1 && /OLD · Update 1/.test(ma.notes[0]), 'projLoad re-dates on the first load only and says so: ' + ma.notes.join(' | '));
}

console.log('DATE-01: a new version is dated by the file data date, never by the save-day clock');
{
  const { HOUSE_DAY0 } = await import('../src/projects/store.ts');
  const api2 = createStore({ E, storage: mem(), fetchText: async (n) => fs.readFileSync('public/uploads/' + n, 'utf8') });
  // a dataset whose file carries its own status date (meupredio.json: CurTime 2022-04-01 08:00, day 0) keeps that date
  const meu = await api2.createProject({ from_template: 'demo-meupredio' });
  ok(meu.cutoffs[0].cutoff_date === '2022-04-01', 'the .sprj status date wins over the calendar day: ' + meu.cutoffs[0].cutoff_date);
  // a dataset with no absolute date at all takes the same house day-0 anchor every screen already reads
  const riv = await api2.createProject({ from_template: 'demo-riv' });
  ok(riv.cutoffs[0].cutoff_date === HOUSE_DAY0 && HOUSE_DAY0 === '2024-07-15', 'an undated dataset is filed at the house day-0 anchor: ' + riv.cutoffs[0].cutoff_date);
  // the rule itself: day 0 + the data day the payload carries, whatever the wall clock reads
  const mk = { activities: [{ id: 'A1', name: 'Only', dur: 3, preds: [] }], calendars: {} };
  const d10 = { ...mk, dataDate: 10 };
  const r1 = await api2.createProject({ project: d10, code: 'DD01', name: 'Dated', startDate: '2025-01-06' });
  ok(r1.cutoffs[0].cutoff_date === '2025-01-16', 'a payload with data day 10 files Update 1 at 2025-01-16 (anchor + 10): ' + r1.cutoffs[0].cutoff_date);
  const r2 = await api2.createProject({ project: mk, code: 'DD02', name: 'Undated' });
  ok(r2.cutoffs[0].cutoff_date === HOUSE_DAY0, 'a payload that states no start files at the house anchor, like the screens show');
  // and an explicit date from the caller still wins over both
  const r3 = await api2.createProject({ project: mk, code: 'DD03', name: 'Typed', startDate: '2025-02-01', cutoff_date: '2025-02-08' });
  ok(r3.cutoffs[0].cutoff_date === '2025-02-08', 'an explicitly stated version date is kept as typed');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
