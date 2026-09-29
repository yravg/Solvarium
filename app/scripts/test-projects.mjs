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

console.log('delete guards');
await throws(() => api.deleteProject(demo.id, 'WRONG'), /does not match/, 'typed code must match');
await api.deleteProject(b2.id, 'new-2');
await throws(() => api.deleteProject(blank.id, 'NEW'), /last remaining/, 'last my project kept');
const dup = await api.duplicateProject(demo.id);
ok(dup.kind === 'my' && dup.cutoffs.length === 3 && dup.code !== demo.code, 'duplicate copies every version');
await api.deleteProject(demo.id, demo.code);
ok((await api.loadVersion(dup.cutoffs[0].id)).project.activities.length === 32, 'duplicate survives source delete');
ok(api.audit().length === 2, 'deletes audited');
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

console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
