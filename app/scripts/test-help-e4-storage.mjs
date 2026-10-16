// Help wave E4, round 2 / storages (Spider help: Storage, Storage properties, Projects and documents window). Hand-computed. Usage: node scripts/test-help-e4-storage.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as S from '../src/projects/storages.js';
import { createStore } from '../src/projects/store.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const names = (rec, o) => S.rows(rec, o).map(r => '-'.repeat(r.depth) + r.name);

console.log('add: same level, one level lower, unique names, default');
let r = S.emptyRecord();
const add = (o) => { const x = S.addStorage(r, o); if (x.rec) r = x.rec; return x; };
const a = add({ name: 'Roads', path: 'D:/p/roads', makeDefault: true });
const c = add({ name: 'Design', under: a.id, lower: true });
const b = add({ name: 'Bridges', under: a.id });
const d = add({ name: 'Rail', under: b.id });
eq(names(r), ['Roads', '-Design', 'Bridges', 'Rail'], 'same level goes after the whole block of the current storage; lower is inside it');
eq(S.defaultId(r), a.id, 'the first storage made default');
eq(add({ name: 'bridges', under: b.id }).error, 'dup', 'names must differ inside one parent (case-insensitive)');
const dup = add({ name: 'Design', under: b.id, lower: true });
eq(names(r), ['Roads', '-Design', 'Bridges', '-Design', 'Rail'], 'the same name is fine under another parent');
r = S.deleteStorage(S.hideStorage(r, dup.id).rec, dup.id).rec;
eq(names(r), ['Roads', '-Design', 'Bridges', 'Rail'], 'back to four');
eq(add({ name: '  ' }).error, 'name', 'a name is required');
eq(add({ name: 'x', under: 'zz' }).error, 'unknown', 'unknown current storage');
eq(S.rows(r)[0].path, 'D:/p/roads', 'the folder path is kept as text');

console.log('edit');
eq(S.editStorage(r, d.id, { name: 'Bridges' }).error, 'dup', 'rename onto a sibling refused');
r = S.editStorage(r, d.id, { name: 'Railways', lazy: true, makeDefault: true }).rec;
eq(S.defaultId(r), d.id, 'Default storage for projects moves to this storage (only one at a time)');
eq(S.rows(r).find(x => x.id === d.id).lazy, true, 'Do not show all names at once is kept');

console.log('hide, restore, delete');
eq(S.hideStorage(r, d.id).error, 'default', 'the default storage cannot be hidden');
r = S.hideStorage(r, a.id).rec;
eq(names(r), ['Bridges', 'Railways'], 'hiding Roads hides Design inside it');
eq(names(r, { showHidden: true }), ['Roads', '-Design', 'Bridges', 'Railways'], 'Show hidden storage lists them again');
eq(S.deleteStorage(r, b.id).error, 'notHidden', 'a visible storage is not deleted for good');
r = S.restoreStorage(r, a.id).rec;
eq(names(r), ['Roads', '-Design', 'Bridges', 'Railways'], 'restore shows them again');
r = S.restoreStorage(S.hideStorage(S.hideStorage(r, c.id).rec, a.id).rec, c.id).rec;
eq(names(r), ['Roads', '-Design', 'Bridges', 'Railways'], 'restoring a child brings its hidden parent back too');
const gone = S.deleteStorage(S.hideStorage(r, a.id).rec, a.id);
eq(names(gone.rec, { showHidden: true }), ['Bridges', 'Railways'], 'delete for good removes the storage and what is inside it');
eq([...gone.removed].sort(), [a.id, c.id].sort(), 'the removed ids are returned so their projects can go to the root');
eq(S.normalize({ list: [{ id: 'x', name: 'N', parent: 'missing' }], defaultProjects: 'x' }).list[0].parent, '', 'a parent that is not there becomes the root');
eq(S.normalize({ list: [{ id: 'x', name: 'N', hidden: true }], defaultProjects: 'x' }).defaultProjects, '', 'a hidden storage cannot stay the default');
eq(S.normalize('junk').list, [], 'junk: empty record');

console.log('storage of a project');
eq(S.storageOf(r, { storage: d.id }), d.id, 'a project in a shown storage');
eq(S.storageOf(S.hideStorage(r, b.id).rec, { storage: b.id }), '', 'in a hidden storage: the root');
eq(S.storageOf(r, { storage: 'nope' }), '', 'unknown storage: the root');
eq(S.storageOf(r, {}), '', 'no storage: the root');

console.log('move');
r = S.emptyRecord();
const m = (n, o = {}) => { const x = S.addStorage(r, { name: n, ...o }); r = x.rec; return x.id; };
const A = m('A'), B = m('B', { under: A }), C = m('C', { under: B }), D = m('D', { under: C });
eq(names(r), ['A', 'B', 'C', 'D'], 'four on one level');
r = S.moveStorage(r, D, 'up').rec; eq(names(r), ['A', 'B', 'D', 'C'], 'up');
r = S.moveStorage(r, D, 'down').rec; eq(names(r), ['A', 'B', 'C', 'D'], 'down');
eq(S.moveStorage(r, A, 'up').error, 'edge', 'first cannot go up');
eq(S.moveStorage(r, D, 'down').error, 'edge', 'last cannot go down');
r = S.moveStorage(r, B, 'right').rec; eq(names(r), ['A', '-B', 'C', 'D'], 'right = one level down, into the storage above');
r = S.moveStorage(r, C, 'right').rec; eq(names(r), ['A', '-B', '-C', 'D'], 'C also goes under A, the sibling above it');
r = S.moveStorage(r, C, 'right').rec; eq(names(r), ['A', '-B', '--C', 'D'], 'C again: now under B, its new sibling above');
r = S.moveStorage(r, D, 'up').rec; eq(names(r), ['D', 'A', '-B', '--C'], 'D up goes above A, the whole block of A stays together');
r = S.moveStorage(r, C, 'left').rec; eq(names(r), ['D', 'A', '-B', '-C'], 'left = one level up, after its parent');
r = S.moveStorage(r, C, 'left').rec; eq(names(r), ['D', 'A', '-B', 'C'], 'left again: to the root after A and its block');
r = S.moveStorage(r, A, 'down').rec; eq(names(r), ['D', 'C', 'A', '-B'], 'moving A down carries B with it');
eq(S.moveStorage(r, D, 'left').error, 'edge', 'a root storage cannot go left');
eq(S.moveStorage(r, D, 'right').error, 'edge', 'the first cannot go right');
const r2 = S.moveStorage(r, A, 'right');
eq(r2.error, undefined, 'right is fine when the names differ (A under C)');
const r3 = S.moveStorage(S.addStorage(r, { name: 'C', under: D, lower: true }).rec, C, 'right');
eq(r3.error, 'dup', 'right is refused when the target already has that name');

console.log('persistence');
let kept = null;
globalThis.localStorage = { getItem: () => kept, setItem: (k, v) => { kept = v; } };
S.save({ ...r, closeAuto: true });
eq(S.load().closeAuto, true, 'save then load');
eq(S.load().list.length, r.list.length, 'the list survives');
kept = '{not json';
eq(S.load().list, [], 'broken storage: empty record');

console.log('a new project goes to the default storage');
{
  const def = S.addStorage(S.emptyRecord(), { name: 'Roads', makeDefault: true });
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  globalThis.localStorage = mem();
  const api = createStore({ E, storage: mem(), fetchText: async (n) => fs.readFileSync('public/uploads/' + n, 'utf8') });
  const p0 = await api.createProject({ from_template: 'blank' });
  eq(p0.storage, undefined, 'no default storage: the project has none (the root)');
  S.save(def.rec);
  const p1 = await api.createProject({ from_template: 'blank' });
  eq(p1.storage, def.id, 'with a default storage the new project is saved in it');
  const demo = await api.createProject({ from_template: 'demo-j30' });
  eq(demo.storage, undefined, 'a demo copy is not put in a storage');
  const p2 = await api.patchProject(p1.id, { storage: '' });
  eq(p2.storage, undefined, 'moving to the root clears it');
  const p3 = await api.patchProject(p1.id, { storage: def.id });
  eq(p3.storage, def.id, 'moving to a storage sets it');
}

console.log(fails ? `\n${fails} FAILED` : '\nall ok');
process.exit(fails ? 1 : 0);
