// Projects store: catalog clones, versions, guards, payload round trip.
// Usage: node scripts/test-projects.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import { createStore, reviveProject, serializeProject, isDemoGalleryProject } from '../src/projects/store.js';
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
  'ZTK EPCI 1E 2412-F-9.xer': 'p6', 'SP Demo/1km_road_1.xer': 'p6', 'P6 24.12/EC00501.XER': 'p6',
  'psplib/j30.sm/j301_1.sm': 'psplib', 'planlabai_dataset/sm_and_xer-20240717/j30.tgz/j3010_1.xer': 'psplib', 'j12051_2.xer': 'psplib', 'psplib/any.xer': 'psplib',
  'Excel gantt chart/Rev 08.xlsm': 'excel', 'a/b.xlsx': 'excel', 'BUN4 Project/x.xlsb': 'excel',
  'SP Demo/1km_road_1.json': 'spider', 'SP Demo/Building.001.sprj': 'spider',
  'x/deck.pptx': 'other', 'note.txt': 'other', 'x.zip': 'other', 'x.pdf': 'other',
};
for (const [rel, cat] of Object.entries(CATS)) ok(categorize(rel) === cat, rel + ' → ' + cat);
ok(resolveLibraryFile(0, '../outside.xer') === null && resolveLibraryFile(0, '..') === null && resolveLibraryFile(9, 'a.xer') === null, 'library file paths cannot leave their folder');

console.log('earned schedule and volatility self-tests (T-35-09, also on the Validation tab)');
{
  const { trendSelfTests } = await import('../src/analysis/forensics/selftest.js');
  const T = trendSelfTests();
  ok(T.length === 4, 'four trend self-tests');
  for (const t of T) ok(t.pass && typeof t.ms === 'number', t.name + ': expected ' + t.expected + ', got ' + t.got);
}

console.log('audit log (T-12-05): append-only, per project, CSV');
{
  const { createAuditLog, auditCsv, diffProjects } = await import('../src/projects/auditLog.js');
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
  const { pickedLibrary, entriesFromInput, entriesFromHandle, shapeLibrary } = await import('../src/projects/libraryCats.js');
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
  const src = fs.readFileSync('src/projects/ProjectsTab.jsx', 'utf8');
  ok(src.includes('showDirectoryPicker') && src.includes('webkitdirectory') && src.includes("tr('projects.pick_folder')"), 'the shelf offers Pick a folder with both browser paths');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
