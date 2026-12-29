// Workspace contract: registry validation, every registered descriptor (valid, unique, file-named by id, its lazy window resolves to a
// file on disk), the api against a stub app, wsCommit / wsSetExt behaviour on a real engine, and the i18n parity of the ws string modules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineFeature, validateFeature, canOpen, CATEGORIES, collectFeatures, byCategory } from '../src/workspace/registry.js';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.ts';
import wsEager from '../src/i18n/ws/index.ts';
import wsLazy from '../src/i18n/ws/lazy.ts';
import '../src/i18n/ws/register.ts';
const ws = { en: { ...wsEager.en, ...wsLazy.en }, id: { ...wsEager.id, ...wsLazy.id } };
import { loadFeatures, FEATURES_DIR, exists } from './lib-workspace.mjs';
import { join } from 'node:path';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// registry
ok(CATEGORIES.length === 10, 'ten categories');
ok(validateFeature({ id: 'x' }).length > 0, 'invalid id rejected');
const f = defineFeature({ id: 'F03', name: 'Calendars', category: 'plan', hotkey: 'Alt+C', load: () => null });
ok(f.state === 'available' && f.minRole === 'viewer' && Object.isFrozen(f), 'defaults and frozen');
assert.throws(() => defineFeature({ id: 'F03', name: 'x', category: 'nope', load: () => null }), /category/); n++;
assert.throws(() => defineFeature({ id: 'F03', name: 'x', category: 'plan', state: 'gated', load: () => null }), /gate/); n++;
ok(canOpen(defineFeature({ id: 'F04', name: 'a', category: 'plan', minRole: 'planner', load: () => null }), 'viewer').ok === false, 'viewer blocked from planner feature');
ok(canOpen(f, 'viewer').ok === true, 'viewer opens an available feature');
ok(byCategory([f]).find(c => c.id === 'plan').features.length === 1, 'byCategory groups');
ok(collectFeatures({ './a.js': { default: f }, './b.js': { default: f } }).length === 1, 'collect dedupes by id');

// every descriptor on disk
const all = await loadFeatures(), seen = new Set(), hot = new Map();
for (const { file, d } of all) {
  ok(d && d.id === file.replace(/\.(js|ts)$/, ''), file + ': file name equals id');
  ok(!seen.has(d.id), d.id + ' unique'); seen.add(d.id);
  ok(validateFeature(d).length === 0, d.id + ' valid: ' + validateFeature(d).join(';'));
  if (d.hotkey) { ok(!hot.has(d.hotkey), d.id + ' hotkey ' + d.hotkey + ' already used by ' + hot.get(d.hotkey)); hot.set(d.hotkey, d.id); }
  if (d.load) {
    const m = /import\(['"]([^'"]+)['"]\)/.exec(d.load.toString()); ok(m, d.id + ': load must be a literal dynamic import');
    if (m) ok(exists(join(FEATURES_DIR, m[1])), d.id + ': its window file ' + m[1] + ' exists');
  }
}

// catalog: the 75 feature screens and 13 workspace screens, each in one category; every descriptor belongs to the catalog
import { CATALOG } from '../src/workspace/catalog.js';
ok(CATALOG.filter(c => c.id[0] === 'F').length >= 75 && CATALOG.filter(c => c.id[0] === 'U').length === 13, 'catalog: 75 F + 13 U');
ok(new Set(CATALOG.map(c => c.id)).size === CATALOG.length, 'catalog ids unique');
ok(CATALOG.every(c => CATEGORIES.some(g => g.id === c.category)), 'catalog categories valid');
for (const { d } of all) ok(CATALOG.some(c => c.id === d.id), d.id + ' is in the catalog');

// api on a stub app
const store = {}; globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
const calls = [];
const app = { project: { ext: { F49: { a: 1 } } }, baseline: { ok: true }, state: { selection: 'a1' }, setState(p) { calls.push(['setState', p]); }, toastUndo(t) { calls.push(['toast', t]); },
  wsCommit(p, l) { calls.push(['commit', l]); return { ok: true }; }, wsSetExt(id, d, l) { calls.push(['ext', id, d]); return { ok: true }; }, unit: () => 'wd', E: {} };
const api = makeApi(app);
ok(api.project() === app.project && api.cpm() === app.baseline && api.unit() === 'wd', 'project / cpm / unit');
ok(api.ext('F49').a === 1 && api.ext('F99') === null, 'ext reads project.ext');
ok(api.commit({}, 'x').ok && calls.some(c => c[0] === 'commit'), 'commit goes through app.wsCommit');
api.prefs('F03').set('w', 5); ok(api.prefs('F03').get('w', 0) === 5 && api.prefs('F03').get('z', 9) === 9, 'prefs round trip');
ok(JSON.stringify(api.selection()) === '["a1"]', 'selection');
ok(api.role() === 'planner', 'default role');

// wsCommit / wsSetExt on a fake app wrapping the real engine
import * as E from '../src/engine/engine.js';
const p0 = E.buildConstruction();
{
  const A = { E, project: p0, baseline: E.solveCPM(p0), leveled: null, levelEvents: null, order: [], orderRule: 'LST', conv: [], log: [], _dragCache: {}, _critCache: null,
    state: { anim: {}, dragLab: {}, editRev: 0, convRev: 0 }, setState(fn) { Object.assign(this.state, typeof fn === 'function' ? fn(this.state) : fn); },
    snapUndo(l) { this._undo = { label: l, before: 1 }; }, toastUndo() {}, spiderRunOf: () => null, spiderSyncEdit: p => p, stopLoop() {}, parityStale() {}, spiderOn: () => false, pushUpdate() {} };
  Object.assign(A, workspaceActions);
  const edited = { ...p0, activities: p0.activities.map((a, i) => (i === 0 ? { ...a, dur: a.dur + 3 } : a)) };
  const r = A.wsCommit(edited, 'Test'); ok(r.ok && A.project === edited && A.baseline === r.cpm && A.state.editRev === 1, 'wsCommit applies and re-solves');
  const r2 = A.wsSetExt('F49', { x: 1 }, 'Fields'); ok(r2.ok && A.project.ext.F49.x === 1, 'wsSetExt stores on the project');
  ok(JSON.parse(JSON.stringify({ ext: A.project.ext })).ext.F49.x === 1, 'ext is plain JSON (saved with the version)');
  A.wsSetExt('F49', null); ok(!('F49' in A.project.ext), 'null clears');
}

// i18n parity of the ws modules
const ke = Object.keys(ws.en).sort().join('|'), ki = Object.keys(ws.id).sort().join('|');
ok(ke === ki, 'ws.en and ws.id carry the same keys');
for (const k of Object.keys(ws.en)) ok(/^ws\.[a-z0-9_]+\.[a-zA-Z0-9_]+$/.test(k), 'ws key shape: ' + k);

console.log('test-workspace: ' + n + ' checks passed (' + all.length + ' feature descriptors)');
