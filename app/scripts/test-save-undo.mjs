// UI-SAVE-UNDO: the undo / save preferences (workspace/logic/savePrefs.js), the autosave ring (workspace/logic/versions.js autoBackup / makeBackup caps),
// the undo step cap (workspace/logic/undoHistory.js setMax) and the app mixin (state/history.js) on a fake app. Pure logic, no browser.
// Usage: node scripts/test-save-undo.mjs   (the Playwright smoke is scripts/test-save-undo-ui.mjs)
import assert from 'node:assert/strict';
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import * as P from '../src/workspace/logic/savePrefs.js';
import * as V from '../src/workspace/logic/versions.js';
import * as H from '../src/workspace/logic/undoHistory.js';
import { historyActions } from '../src/state/history.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const m = new Map(); return { m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
// a storage with a size budget in characters: setItem throws past it, like a full localStorage
const small = (budget) => { const s = mem(), set = s.setItem; s.setItem = (k, v) => { let used = 0; for (const [kk, vv] of s.m) if (kk !== k) used += kk.length + vv.length; if (used + k.length + String(v).length > budget) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' }); set(k, v); }; return s; };
const p0 = E.buildConstruction();

// ============================================================ preferences
console.log('preferences');
{
  eq(P.readPrefs(mem()), { undoSteps: 200, autoSave: true, autoMax: 10, autoSec: 30, backupMax: 8, backSteps: 40 }, 'defaults: 200 undo steps, autosave on, 10 automatic saves, every 30 s, 8 manual backups');
  const bad = mem(); bad.setItem(P.KEY, '{not json'); eq(P.readPrefs(bad), P.DEFAULTS, 'a damaged record reads as the defaults');
  eq(P.readPrefs({ getItem() { throw new Error('blocked'); } }), P.DEFAULTS, 'blocked storage reads as the defaults');
  const c = P.clean({ undoSteps: 0, autoMax: 99, autoSec: 5 });
  eq([c.undoSteps, c.autoMax, c.autoSec], [1, 50, 10], 'values clamp to their range: 1.., ..50, 10..');
  eq([P.clean({ undoSteps: 1e9 }).undoSteps, P.clean({ autoSec: 9999 }).autoSec, P.clean({ autoMax: 0 }).autoMax], [100000, 600, 1], 'upper and lower limits: 100000 steps, 600 s, 1 automatic save');
  eq([P.clean({ undoSteps: 'abc' }).undoSteps, P.clean({ autoMax: '' }).autoMax, P.clean({ autoSec: null }).autoSec, P.clean({ undoSteps: 12.6 }).undoSteps], [200, 10, 30, 13], 'text or blank falls back to the default, a fraction rounds');
  eq([P.clean({ autoSave: false }).autoSave, P.clean({ autoSave: 'no' }).autoSave, P.clean(null).autoSave], [false, true, true], 'autosave is a real boolean; anything else is the default (on)');
  const st = mem(), w = P.writePrefs(st, { undoSteps: 50, autoMax: 3 });
  eq(w, { undoSteps: 50, autoSave: true, autoMax: 3, autoSec: 30, backupMax: 8, backSteps: 40 }, 'a write returns the merged, clamped preferences');
  eq(P.readPrefs(st), w, 'and they read back');
  eq(P.writePrefs(st, { autoSave: false }).undoSteps, 50, 'a patch keeps the other fields');
  const full = { getItem: () => null, setItem() { throw new Error('quota'); } };
  eq(P.writePrefs(full, { autoMax: 4 }).autoMax, 4, 'a refused write still returns the value (kept in memory for this session)');
  eq([P.depthOf({ ext: { F31: { depth: 40 } } }, { undoSteps: 90 }), P.depthOf({ ext: {} }, { undoSteps: 90 }), P.depthOf(null, P.DEFAULTS), P.depthOf({ ext: { F31: { depth: 0 } } }, { undoSteps: 90 })], [40, 90, 200, 90],
    'depth: the project\'s own F31 depth first, then the user preference, then 200');
}

// ============================================================ W-57: the manual backup cap and the named storages
console.log('backup cap and named storages');
{
  // migration: a record saved before backupMax existed reads as the default 8, and its other values survive
  const old = mem(); old.setItem(P.KEY, JSON.stringify({ undoSteps: 77, autoSave: false, autoMax: 4, autoSec: 60 }));
  eq(P.readPrefs(old), { undoSteps: 77, autoSave: false, autoMax: 4, autoSec: 60, backupMax: 8, backSteps: 40 }, 'saved settings without backupMax keep their values and get the default 8');
  eq([V.BACKUP_MAX, P.DEFAULTS.backupMax], [8, 8], 'the default cap stays 8');
  eq([P.clean({ backupMax: 0 }).backupMax, P.clean({ backupMax: 999 }).backupMax, P.clean({ backupMax: '' }).backupMax, P.clean({ backupMax: 'x' }).backupMax, P.clean({ backupMax: 12.4 }).backupMax], [1, 50, 8, 8, 12], 'the cap is clamped to 1..50, blank or text is 8');
  eq(P.writePrefs(old, { backupMax: 20 }).backupMax, 20, 'the cap is written with the other save settings');
  eq(P.readPrefs(old).undoSteps, 77, 'and the others are kept');
  // the cap is applied by makeBackup; automatic saves stay their own ring
  const T0 = Date.UTC(2026, 9, 1, 10, 0), base = { pid: 1, code: 'RIV', cid: 7, ver: 1, label: 'Update 1', project: p0 };
  const man = (st) => V.listBackups(st, 1, T0 + 1e6).filter(b => b.trigger !== 'autosave');
  const a = mem(); for (let i = 0; i < 12; i++) V.makeBackup(a, { ...base, at: T0 + i, label: 'm' + i });
  eq(man(a).length, 8, 'no setting: eight manual backups');
  const b = mem(); for (let i = 0; i < 12; i++) V.makeBackup(b, { ...base, at: T0 + i, label: 'm' + i, backupMax: 3 });
  eq(man(b).map(x => x.label), ['m11', 'm10', 'm9'], 'a cap of 3 keeps the newest three');
  V.autoBackup(b, { ...base, at: T0 + 50 }, 2); V.makeBackup(b, { ...base, at: T0 + 60, label: 'm12', backupMax: 3 });
  eq([man(b).length, V.listBackups(b, 1, T0 + 1e6).filter(x => x.trigger === 'autosave').length], [3, 1], 'automatic saves do not count against the manual cap');
  const c = mem(); for (let i = 0; i < 20; i++) V.makeBackup(c, { ...base, at: T0 + i, backupMax: 15 });
  eq(man(c).length, 15, 'a larger cap keeps more');
  V.makeBackup(c, { ...base, at: T0 + 30, backupMax: 5 });
  eq(man(c).length, 5, 'lowering the cap trims on the next backup');
  const d = mem(); V.makeBackup(d, { ...base, at: T0, backupMax: 0 }); V.makeBackup(d, { ...base, at: T0 + 1, backupMax: 'x' });
  eq(man(d).length, 2, 'a bad cap falls back to the default instead of dropping the backup just made');
  // named storages (APP-005): a registry kept beside the projects; deleting one never deletes a project
  const reg = mem();
  eq(V.readStorages(reg), { v: 1, seq: 0, list: [], assign: {} }, 'no registry: no named storages');
  const s1 = V.createStorage(reg, '  Client files '), s2 = V.createStorage(reg, 'Archive 2025');
  eq(V.readStorages(reg).list.map(x => x.name), ['Client files', 'Archive 2025'], 'created, names trimmed');
  for (const bad of ['', '   ', 'client FILES', 'My projects', 'demo projects', 'Reference books', 'x'.repeat(41)]) assert.throws(() => V.createStorage(reg, bad), Error), n++;
  V.renameStorage(reg, s2.id, 'Archive'); eq(V.readStorages(reg).list[1].name, 'Archive', 'renamed');
  V.renameStorage(reg, s1.id, 'client files'); eq(V.readStorages(reg).list[0].name, 'client files', 'a name may change only its case');
  assert.throws(() => V.renameStorage(reg, s1.id, 'archive'), /already/); n++;
  assert.throws(() => V.renameStorage(reg, 'nope', 'Zed'), /no storage/); n++;
  const rows = [{ id: 1, code: 'A', kind: 'my' }, { id: 2, code: 'B', kind: 'my' }, { id: 3, code: 'C', kind: 'my' }, { id: 4, code: 'D', kind: 'demo' }];
  V.assignProject(reg, 1, s1.id); V.assignProject(reg, 2, s1.id); V.assignProject(reg, 3, s2.id);
  const R = V.readStorages(reg), codes = (tab) => V.rowsIn(rows, tab, R).map(r => r.code);
  eq([codes(s1.id), codes(s2.id), codes('my')], [['A', 'B'], ['C'], []], 'projects are listed in their own storage and leave My projects');
  eq(V.rowsIn(rows, 'my').map(r => r.code), V.rowsIn(rows, 'my', V.readStorages(mem())).map(r => r.code), 'without a registry My projects is unchanged');
  eq(V.storageOfProject(R, 3), s2.id, 'a project knows its storage'); eq(V.storageOfProject(R, 4), null, 'a project in none is in My projects');
  V.assignProject(reg, 2, null); eq(V.rowsIn(rows, s1.id, V.readStorages(reg)).map(r => r.code), ['A'], 'moved back to My projects');
  assert.throws(() => V.assignProject(reg, 9, 'nope'), /no storage/); n++;
  const rid = V.deleteStorage(reg, s1.id);
  eq([rid, V.readStorages(reg).list.map(x => x.id), V.storageOfProject(V.readStorages(reg), 1)], [[1], [s2.id], null], 'delete returns the projects it held to My projects (their ids come back), nothing else changes');
  // the backups key by project, so they follow the project into its storage
  const st = mem(); V.makeBackup(st, { ...base, pid: 3, code: 'C', at: T0 }); V.makeBackup(st, { ...base, pid: 1, code: 'A', at: T0 });
  const inStore = (b) => V.rowsIn(rows.filter(r => r.id === b.pid), s2.id, V.readStorages(reg)).length === 1; // the F05 backups list filters this way
  eq(V.listBackups(st, null, T0 + 1).filter(inStore).map(b => b.code), ['C'], 'the backup of a project in a named storage is found through that project');
  // a damaged registry reads as empty; a refused write is an error the caller can show
  const bad = mem(); bad.setItem(V.STORAGES_KEY, '{oops'); eq(V.readStorages(bad).list, [], 'a damaged registry reads as empty');
  assert.throws(() => V.createStorage({ getItem: () => null, setItem() { throw new Error('quota'); } }, 'Z'), /could not be saved/); n++;
}

// ============================================================ the autosave ring
console.log('autosave ring');
{
  const T0 = Date.UTC(2026, 9, 1, 10, 0), base = { pid: 1, code: 'RIV', cid: 7, ver: 1, label: 'Update 1', project: p0 };
  const autos = (st, pid = 1) => V.listBackups(st, pid, T0 + 1e6).filter(b => b.trigger === 'autosave');
  const manual = (st, pid = 1) => V.listBackups(st, pid, T0 + 1e6).filter(b => b.trigger !== 'autosave');
  const st = mem();
  for (let i = 0; i < 3; i++) V.makeBackup(st, { ...base, at: T0 + i, label: 'save ' + i });
  for (let i = 0; i < 12; i++) V.autoBackup(st, { ...base, at: T0 + 100 + i, label: 'auto ' + i }, 10);
  eq(autos(st).map(b => b.label), Array.from({ length: 10 }, (_, i) => 'auto ' + (11 - i)), 'twelve automatic saves keep the newest ten');
  eq(manual(st).map(b => b.label), ['save 2', 'save 1', 'save 0'], 'the three manual saves are untouched by the automatic ones');
  eq(autos(st).map(b => b.trigger), Array(10).fill('autosave'), 'each says it was automatic');
  V.autoBackup(st, { ...base, at: T0 + 200 }, 3);
  eq(autos(st).length, 3, 'lowering the maximum to 3 trims the ring on the next automatic save');
  const keysOf = (s) => [...s.m.keys()].filter(k => /^airl\.projects\.v1\.bak\.\d+$/.test(k)).length;
  eq(keysOf(st), autos(st).length + manual(st).length, 'a trimmed backup\'s payload is removed with it (no orphan payloads)');
  for (let i = 0; i < 12; i++) V.makeBackup(st, { ...base, at: T0 + 300 + i, label: 'more ' + i });
  eq([manual(st).length, autos(st).length], [V.BACKUP_MAX, 3], 'manual saves stay capped at ' + V.BACKUP_MAX + ' per project and do not push automatic ones out');
  V.autoBackup(st, { ...base, pid: 2, code: 'B', cid: 9, at: T0 + 400 }, 2);
  eq([autos(st, 2).length, autos(st).length], [1, 3], 'another project\'s automatic saves are its own ring');
  const bare = mem(); V.makeBackup(bare, { ...base, at: T0 }); V.autoBackup(bare, { ...base, at: T0 + 1 });
  eq(V.listBackups(bare, 1, T0 + 2).map(b => b.trigger), ['autosave', 'save'], 'default maximum without an argument is ' + V.AUTO_MAX);
}

console.log('autosave ring: full storage');
{
  const T0 = Date.UTC(2026, 9, 1, 10, 0), base = { pid: 1, code: 'RIV', cid: 7, ver: 1, label: 'Update 1', project: p0 };
  const size = V.makeBackup(mem(), { ...base, at: T0 }).bytes;
  // room for the index plus about four copies: the fifth write needs the oldest automatic save to go
  const st = small(size * 4 + 2500);
  V.makeBackup(st, { ...base, at: T0, label: 'saved' });
  const got = [];
  for (let i = 0; i < 8; i++) got.push(V.autoBackup(st, { ...base, at: T0 + 10 + i, label: 'auto ' + i }, 10));
  const autos = V.listBackups(st, 1, T0 + 1e6).filter(b => b.trigger === 'autosave');
  ok(got.every(Boolean), 'when the storage is full the oldest automatic save is dropped and the write retried (' + got.filter(Boolean).length + ' of 8 written)');
  eq(autos[0].label, 'auto 7', 'the newest automatic save is the one that was just written');
  ok(autos.length < 8 && autos.length >= 2, 'the ring is smaller than asked, as the storage allows (' + autos.length + ')');
  eq(V.listBackups(st, 1, T0 + 1e6).filter(b => b.trigger === 'save').map(b => b.label), ['saved'], 'a full storage never costs a manual save');
  eq([...st.m.keys()].filter(k => /^airl\.projects\.v1\.bak\.\d+$/.test(k)).length, V.listBackups(st, 1, T0 + 1e6).length, 'no payload without an index row after the retries');
  const tiny = small(size / 2), r = V.autoBackup(tiny, { ...base, at: T0 }, 10);
  eq(r, null, 'when even one copy does not fit the call says so (null), for the caller to show');
  eq(V.listBackups(tiny, 1, T0 + 1).length, 0, 'and leaves nothing half written');
}

// ============================================================ undo step cap
console.log('undo step cap');
{
  const h = H.createHistory(10); for (let i = 1; i <= 8; i++) H.push(h, { label: 's' + i, snap: i });
  H.setMax(h, 5);
  eq([h.steps.length, h.cursor, h.steps[0].label, h.max], [5, 5, 's4', 5], 'lowering the cap drops the oldest steps and keeps the cursor on the live state');
  H.moveTo(h, 3, () => 'LIVE');
  H.setMax(h, 3);
  eq([h.steps.map(s => s.label), h.cursor], [['s6', 's7', 's8'], 1], 'with undone steps the cursor follows the dropped ones');
  H.setMax(h, 50); H.push(h, { label: 'n', snap: 9 });
  eq([h.max, h.steps.length], [50, 2], 'raising the cap changes nothing until steps are added (and a new edit drops the redo tail)');
  eq(H.setMax(H.createHistory(), 0).max, 1, 'a cap below 1 becomes 1');
}

// ============================================================ the app mixin on a fake app
console.log('app mixin');
{
  const store = mem(); globalThis.localStorage = store;
  const T0 = Date.UTC(2026, 9, 1, 10, 0);
  const app = Object.assign({ project: p0, state: { startDate: '2024-07-15', ready: true, editRev: 0 }, _histDirty: 0, _hist: null, _undo: null,
    setState(f) { this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; }, wsToast(m) { (this.toasts = this.toasts || []).push(m); }, toastUndo(m) { (this.toasts = this.toasts || []).push(m); },
    projActive() { return { project: { id: 1, code: 'RIV' }, cutoff: { id: 7, ver: 1, label: 'Update 1' } }; }, _custom: { proj: { id: 1, code: 'RIV', cutoffId: 7, label: 'Update 1' } }, histInstallKeys() {} },
  historyActions);
  app._V = V; // the lazy chunk, loaded
  eq(app.histPrefs(), P.DEFAULTS, 'the app reads the preferences once');
  eq(app.histDepth(), 200, 'logbook depth defaults to the preference (200)');
  app.histSetPrefs({ undoSteps: 7 });
  eq([app.histDepth(), app.histUndoMax()], [7, 7], 'a changed preference applies at once, without reload');
  app.project = { ...p0, ext: { F31: { depth: 33 } } }; eq(app.histDepth(), 33, 'the project\'s own depth wins'); app.project = p0;
  const h = app.histSync(); eq(h.max, 7, 'the history made after the change uses the new cap');
  for (let i = 0; i < 9; i++) h.steps.push({ id: i, label: 'x' + i, snap: i }), h.cursor = h.steps.length;
  app._undo = h.steps[8].snap; // the undo button points at the newest applied step, as histSnap leaves it
  app.histSetPrefs({ undoSteps: 4 }); eq(h.steps.length, 4, 'lowering the cap trims the live history');

  app._histDirty = 3; app._hist.seq = 5;
  ok(app.histAutosave() === true, 'a tick with unsaved edits writes the crash-recovery slot');
  let list = V.listBackups(store, 1, Date.now()).filter(b => b.trigger === 'autosave');
  eq(list.length, 1, 'and one automatic save in the ring');
  ok(app.histAutosave() === true && V.listBackups(store, 1, Date.now()).filter(b => b.trigger === 'autosave').length === 1, 'a tick with no change since the last one adds nothing to the ring');
  app._histDirty = 4; app._hist.seq = 6; app.histAutosave();
  eq(V.listBackups(store, 1, Date.now()).filter(b => b.trigger === 'autosave').length, 2, 'a new edit adds one');
  app.histSetPrefs({ autoMax: 1 }); app._histDirty = 5; app._hist.seq = 7; app.histAutosave();
  eq(V.listBackups(store, 1, Date.now()).filter(b => b.trigger === 'autosave').length, 1, 'the maximum is read at write time');
  const info = app.histSaveInfo();
  eq([info.unsaved, info.autoOn, info.autoMax, info.tooLarge, typeof info.autoAt], [5, true, 1, false, 'number'], 'the save info says unsaved edits, autosave on, the maximum, not too large, and when the last one ran');
  app.histSetPrefs({ autoSave: false }); app._histDirty = 6; app._hist.seq = 8;
  eq(app.histAutosave(), false, 'autosave off: nothing is written');
  eq(V.listBackups(store, 1, Date.now()).filter(b => b.trigger === 'autosave').length, 1, 'and nothing is added to the ring');
  app.histSetPrefs({ autoSave: true });
  const big = { ...p0, activities: new Array(20001).fill(p0.activities[0]) }; app.project = big;
  eq([app.histAutosave(), app.histSaveInfo().tooLarge], [false, true], 'a schedule over the lazy limit is not autosaved, and the save info says it is too large');
  app.project = p0;
  // a full storage: the ring cannot be written, the user is told once, not every tick
  globalThis.localStorage = small(10); app._histDirty = 7; app._hist.seq = 9; app.toasts = [];
  app.histAutosave(); app._hist.seq = 10; app.histAutosave(); app._hist.seq = 11; app.histAutosave();
  ok(app.toasts.length === 1 && /storage|full|space/i.test(app.toasts[0]), 'a failed automatic save shows a notice once (' + JSON.stringify(app.toasts) + ')');
  ok(app.histSaveInfo().autoErr, 'and the save info keeps the failure for the menu');
}

console.log('\n' + n + ' checks passed');
